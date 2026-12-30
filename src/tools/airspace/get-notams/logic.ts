// get_notams: NOTAMs in force and upcoming from the first source that answers (sources.ts), filtered
// and shaped for the caller. An answer that may lack NOTAMs is flagged, since "not fetched" must not
// read as "none".

import {
  coverageNote,
  flightContext,
  type DroppedNotam,
  type RelevanceCounts,
} from "./flight-filter";
import type { GetNotamsInput } from "./schema";
import {
  shapeNotams,
  type CategorizedNotam,
  type CategoryCounts,
  type CompactNotam,
} from "./shape";
import { loadNotams, type SourceName } from "./sources";

export interface NotamsResult {
  icao: string;
  source: SourceName;
  /** NOTAMs returned, after the caller's filter and cap. */
  count: number;
  /** NOTAMs the source returned, before any filter. */
  totalCount: number;
  /** Categories of all totalCount NOTAMs, filtered or not. */
  countsByCategory: CategoryCounts;
  /** True when maxResults left matching NOTAMs out. */
  isTruncated: boolean;
  notams: CategorizedNotam[] | CompactNotam[];
  /** With flight only: NOTAMs that can't match it, each with the reason. */
  dropped?: DroppedNotam[];
  /** With flight only: the NOTAMs not dropped, before categories and maxResults. */
  countsByRelevance?: RelevanceCounts;
  /** NOTAMs may be missing: a stale or unavailable feed, an empty SkyLink answer, or a failed source and an empty fallback. */
  isPossiblyIncomplete: boolean;
  notes: string[];
}

/** Names the NOTAMs filed for another location, e.g. the FIR's NOTAMs returned with an airport. */
function otherLocationNote(icao: string, notams: { location: string | null }[]): string[] {
  const others = notams.filter((notam) => notam.location && notam.location !== icao);
  if (others.length === 0) return [];
  const locations = [...new Set(others.map((notam) => notam.location))].join(", ");
  return [
    `${String(others.length)} of these ${others.length === 1 ? "is" : "are"} filed for ${locations} (usually the FIR the airport lies in), not ${icao} itself: see each NOTAM's location.`,
  ];
}

function upcomingNote(notams: { isUpcoming: boolean }[]): string[] {
  const upcoming = notams.filter((notam) => notam.isUpcoming).length;
  if (upcoming === 0) return [];
  return [
    `${String(upcoming)} of these ${upcoming === 1 ? "is" : "are"} not in force yet (isUpcoming): compare startUtc and endUtc with the flight's times.`,
  ];
}

/** NOTAMs in force and upcoming for the location, from the first configured source that answers; filtered by the flight when one is given. */
export async function getNotams(input: GetNotamsInput): Promise<NotamsResult> {
  const { icao, preferredSource } = input;
  const flight = input.flight ? await flightContext([icao], input.flight) : null;
  const loaded = await loadNotams({ icao, preferredSource, untilMs: flight?.path.period.toMs });
  const { notams, notes: shapeNotes, ...counts } = shapeNotams(loaded.notams, input, flight);
  return {
    icao,
    source: loaded.source,
    count: notams.length,
    ...counts,
    notams,
    isPossiblyIncomplete: loaded.isPossiblyIncomplete,
    notes: [
      ...loaded.notes,
      ...upcomingNote(notams),
      ...otherLocationNote(icao, notams),
      ...shapeNotes,
      ...(flight ? [coverageNote(icao)] : []),
    ],
  };
}
