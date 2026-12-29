// Output control for get_notams: filter by flight and category, cap the count, compact each NOTAM.
// Counts are always taken over the whole set, so an agent knows what it skipped.

import { notamCategory, type NotamCategory } from "../../../utils/notam/notam-category";
import type { NotamRelevance } from "../../../utils/notam/notam-relevance";
import {
  byRelevance,
  filterByFlight,
  type DroppedNotam,
  type FilteredNotams,
  type FlightContext,
  type RelevanceCounts,
} from "./flight-filter";
import type { Notam } from "./normalize";
import type { GetNotamsInput } from "./schema";

/** Characters of `text` kept by `compact`. */
export const COMPACT_TEXT_CHARS = 200;

const CATEGORY_ORDER: Record<NotamCategory, number> = {
  critical: 0,
  operational: 1,
  informational: 2,
};

export type CategorizedNotam = Notam & {
  category: NotamCategory;
  /** With flight only: how it bears on the flight, and why. */
  relevance?: NotamRelevance;
  reason?: string;
};
/** A NOTAM without geo and with its text cut to COMPACT_TEXT_CHARS. */
export type CompactNotam = Omit<CategorizedNotam, "geo"> & { isTextTruncated: boolean };

export type CategoryCounts = Record<NotamCategory, number>;

export interface ShapedNotams {
  notams: CategorizedNotam[] | CompactNotam[];
  totalCount: number;
  countsByCategory: CategoryCounts;
  isTruncated: boolean;
  /** With flight only: the NOTAMs that can't match it. */
  dropped?: DroppedNotam[];
  /** With flight only: the NOTAMs not dropped, before categories and maxResults. */
  countsByRelevance?: RelevanceCounts;
  notes: string[];
}

type UnfilteredNotams = Pick<FilteredNotams, "kept" | "notes">;
type ShapeOptions = Pick<GetNotamsInput, "categories" | "maxResults" | "compact">;

const timeOf = (iso: string | null): number | null => (iso ? Date.parse(iso) : null);

/** Critical first, then operational, then informational; each by start time, unknown start last. */
function byPriority(a: CategorizedNotam, b: CategorizedNotam): number {
  const byCategory = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
  if (byCategory !== 0) return byCategory;
  return (timeOf(a.startUtc) ?? Infinity) - (timeOf(b.startUtc) ?? Infinity);
}

function compactOf({ geo: _geo, ...notam }: CategorizedNotam): CompactNotam {
  const isTextTruncated = notam.text.length > COMPACT_TEXT_CHARS;
  const text = isTextTruncated ? `${notam.text.slice(0, COMPACT_TEXT_CHARS)}…` : notam.text;
  return { ...notam, text, isTextTruncated };
}

function countByCategory(notams: CategorizedNotam[]): CategoryCounts {
  const counts: CategoryCounts = { critical: 0, operational: 0, informational: 0 };
  for (const notam of notams) counts[notam.category] += 1;
  return counts;
}

interface Counts {
  /** NOTAMs before categories: all of them, or those the flight filter kept. */
  candidates: number;
  matched: number;
  returned: number;
}

function shapeNotes(counts: Counts, options: ShapeOptions, order: string): string[] {
  const { candidates, matched, returned } = counts;
  const notes: string[] = [];
  if (options.categories && matched < candidates) {
    notes.push(
      `${String(matched)} of ${String(candidates)} NOTAMs match categories ${options.categories.join(", ")}; countsByCategory covers every NOTAM the source returned.`,
    );
  }
  if (returned < matched) {
    notes.push(
      `Showing the first ${String(returned)} of ${String(matched)} (${order}): raise maxResults or narrow categories to see the rest.`,
    );
  }
  if (options.compact) {
    notes.push(
      `Compact: geo omitted and text cut to ${String(COMPACT_TEXT_CHARS)} characters (isTextTruncated); call again without compact for the full text or a map.`,
    );
  }
  return notes;
}

/** Sorted by relevance with a flight, by category when capped, else in source order. */
function ordered(notams: CategorizedNotam[], hasFlight: boolean, isCapped: boolean) {
  if (hasFlight) return [...notams].sort(byImportance);
  return isCapped ? [...notams].sort(byPriority) : notams;
}

/** Most relevant first, then by category and start time. */
export const byImportance = (a: CategorizedNotam, b: CategorizedNotam): number =>
  byRelevance(a, b) || byPriority(a, b);

export const categorized = (notam: Notam): CategorizedNotam => ({
  ...notam,
  category: notamCategory(notam),
});

/** Categorizes every NOTAM, then applies the flight filter, the caller's categories, cap and compact form. */
export function shapeNotams(
  notams: Notam[],
  options: ShapeOptions,
  flight: FlightContext | null = null,
): ShapedNotams {
  const all = notams.map(categorized);
  const {
    kept: candidates,
    notes: flightNotes,
    ...flightFields
  }: UnfilteredNotams | FilteredNotams = flight
    ? filterByFlight(all, flight)
    : { kept: all, notes: [] };
  const { categories, maxResults } = options;
  const matched = categories
    ? candidates.filter((notam) => categories.includes(notam.category))
    : candidates;
  const kept = ordered(matched, flight !== null, maxResults !== undefined).slice(0, maxResults);
  const counts = { candidates: candidates.length, matched: matched.length, returned: kept.length };
  const order = flight ? "most relevant first" : "critical first, then by start time";
  return {
    notams: options.compact ? kept.map(compactOf) : kept,
    totalCount: all.length,
    countsByCategory: countByCategory(all),
    isTruncated: kept.length < matched.length,
    ...flightFields,
    notes: [...flightNotes, ...shapeNotes(counts, options, order)],
  };
}
