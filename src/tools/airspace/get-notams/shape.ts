// Output control for get_notams: filter by category, cap the count, compact each NOTAM.
// Counts are always taken over the whole set, so an agent knows what it skipped.

import { notamCategory, type NotamCategory } from "../../../utils/notam/notam-category";
import type { Notam } from "./normalize";
import type { GetNotamsInput } from "./schema";

/** Characters of `text` kept by `compact`. */
export const COMPACT_TEXT_CHARS = 200;

const CATEGORY_ORDER: Record<NotamCategory, number> = {
  critical: 0,
  operational: 1,
  informational: 2,
};

export type CategorizedNotam = Notam & { category: NotamCategory };
/** A NOTAM without geo and with its text cut to COMPACT_TEXT_CHARS. */
export type CompactNotam = Omit<CategorizedNotam, "geo"> & { isTextTruncated: boolean };

export type CategoryCounts = Record<NotamCategory, number>;

export interface ShapedNotams {
  notams: CategorizedNotam[] | CompactNotam[];
  totalCount: number;
  countsByCategory: CategoryCounts;
  isTruncated: boolean;
  notes: string[];
}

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
  total: number;
  matched: number;
  returned: number;
}

function shapeNotes({ total: totalCount, matched, returned }: Counts, options: ShapeOptions) {
  const notes: string[] = [];
  if (options.categories && matched < totalCount) {
    notes.push(
      `${String(matched)} of ${String(totalCount)} NOTAMs match categories ${options.categories.join(", ")}; countsByCategory covers all ${String(totalCount)}.`,
    );
  }
  if (returned < matched) {
    notes.push(
      `Showing the first ${String(returned)} of ${String(matched)} (critical first, then by start time): raise maxResults or narrow categories to see the rest.`,
    );
  }
  if (options.compact) {
    notes.push(
      `Compact: geo omitted and text cut to ${String(COMPACT_TEXT_CHARS)} characters (isTextTruncated); call again without compact for the full text or a map.`,
    );
  }
  return notes;
}

/** Categorizes every NOTAM, then applies the caller's filters, cap and compact form. */
export function shapeNotams(notams: Notam[], options: ShapeOptions): ShapedNotams {
  const all = notams.map((notam) => ({ ...notam, category: notamCategory(notam) }));
  const { categories, maxResults } = options;
  const matched = categories ? all.filter((notam) => categories.includes(notam.category)) : all;
  const isTruncated = maxResults !== undefined && matched.length > maxResults;
  const kept =
    maxResults === undefined ? matched : [...matched].sort(byPriority).slice(0, maxResults);
  return {
    notams: options.compact ? kept.map(compactOf) : kept,
    totalCount: all.length,
    countsByCategory: countByCategory(all),
    isTruncated,
    notes: shapeNotes(
      { total: all.length, matched: matched.length, returned: kept.length },
      options,
    ),
  };
}
