// get_notams: NOTAMs in force and upcoming, from SkyLink (SKYLINK_NOTAM_API_KEY) or Notamify
// (NOTAMIFY_API_KEY). Only sources with a key are tried; when both have one, the second is the
// fallback of the first, also when the first answers nothing from a stale or unavailable feed.
// An answer that may lack NOTAMs is flagged, since "not fetched" must not read as "none".

import { fetchNotamifyNotams } from "../../../utils/notam-api";
import { fetchSkylinkNotams, SKYLINK_KEY_ENV } from "../../../utils/notam/skylink";
import {
  flightContext,
  type DroppedNotam,
  type FlightContext,
  type RelevanceCounts,
} from "./flight-filter";
import { fromNotamify, fromSkylink, type Notam } from "./normalize";
import type { GetNotamsInput } from "./schema";
import {
  shapeNotams,
  type CategorizedNotam,
  type CategoryCounts,
  type CompactNotam,
} from "./shape";

type SourceName = "SkyLink" | "Notamify";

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

interface Fetched {
  notams: Notam[];
  /** Why the list may lack NOTAMs; null when the source is healthy. */
  feedProblem: string | null;
}

interface Source {
  name: SourceName;
  keyEnv: string;
  /** NOTAMs from now to at least `untilMs` (default: what the source gives without a period). */
  fetch: (icao: string, untilMs?: number) => Promise<Fetched>;
  /** A limit of this source's answers. */
  limitNote?: (untilMs?: number) => string;
}

const SKYLINK: Source = {
  name: "SkyLink",
  keyEnv: SKYLINK_KEY_ENV,
  fetch: async (icao) => {
    const { notams, feedProblem } = await fetchSkylinkNotams(icao);
    return { notams: notams.map(fromSkylink), feedProblem };
  },
};
const NOTAMIFY: Source = {
  name: "Notamify",
  keyEnv: "NOTAMIFY_API_KEY",
  fetch: async (icao, untilMs) => {
    const { notams, feedProblem } = await fetchNotamifyNotams(icao, untilMs);
    return { notams: notams.map(fromNotamify), feedProblem };
  },
  limitNote: (untilMs) =>
    `Notamify is asked for ${untilMs === undefined ? "today and tomorrow" : "NOTAMs up to the end of the flight"} only: NOTAMs that start later are not in this list.`,
};

/** The sources with a key, the preferred one first. */
function configuredSources(preferred: GetNotamsInput["preferredSource"]): Source[] {
  const order = preferred === "notamify" ? [NOTAMIFY, SKYLINK] : [SKYLINK, NOTAMIFY];
  const configured = order.filter((source) => Boolean(process.env[source.keyEnv]));
  if (configured.length === 0) {
    throw new Error(
      `No NOTAM source is configured: set ${SKYLINK_KEY_ENV} (skylinkapi.com) or NOTAMIFY_API_KEY (notamify.com). Meanwhile, check an official NOTAM office.`,
    );
  }
  return configured;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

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

interface Answer extends Fetched {
  source: Source;
  notes: string[];
}

const CHECK_OFFICIAL = "check an official source before flight.";
const CHECK_OFFICE = "check an official NOTAM office";

interface Request {
  input: GetNotamsInput;
  flight: FlightContext | null;
}

/** The tool's result; `isFallback` when an earlier source gave nothing usable. */
function result({ input, flight }: Request, answer: Answer, isFallback: boolean): NotamsResult {
  const { source, feedProblem } = answer;
  const isEmptyFallback = isFallback && answer.notams.length === 0;
  const { notams, notes: shapeNotes, ...counts } = shapeNotams(answer.notams, input, flight);
  const notes = [
    ...answer.notes,
    ...(feedProblem ? [`${feedProblem}: NOTAMs may be missing, ${CHECK_OFFICIAL}`] : []),
    ...(isEmptyFallback
      ? [
          `The fallback found none, which may mean missing data rather than no NOTAMs: ${CHECK_OFFICIAL}`,
        ]
      : []),
    ...(source.limitNote ? [source.limitNote(flight?.path.period.toMs)] : []),
    ...upcomingNote(notams),
    ...otherLocationNote(input.icao, notams),
    ...shapeNotes,
  ];
  return {
    icao: input.icao,
    source: source.name,
    count: notams.length,
    ...counts,
    notams,
    isPossiblyIncomplete: feedProblem !== null || isEmptyFallback,
    notes,
  };
}

type Attempt = { fetched: Fetched } | { failure: string };

async function attempt(source: Source, { input, flight }: Request): Promise<Attempt> {
  try {
    return { fetched: await source.fetch(input.icao, flight?.path.period.toMs) };
  } catch (error) {
    return { failure: reasonOf(error) };
  }
}

/** Why the first source's answer is not enough on its own; null when it is. */
function shortfall(tried: Attempt): string | null {
  if ("failure" in tried) return tried.failure;
  return tried.fetched.notams.length === 0 ? tried.fetched.feedProblem : null;
}

/** NOTAMs in force and upcoming for the location, from the first configured source that answers; filtered by the flight when one is given. */
export async function getNotams(input: GetNotamsInput): Promise<NotamsResult> {
  const { icao, preferredSource } = input;
  const [first, second] = configuredSources(preferredSource);
  if (!first) throw new Error("No NOTAM source is configured");
  const request = { input, flight: input.flight ? await flightContext(icao, input.flight) : null };
  const primary = await attempt(first, request);
  const problem = shortfall(primary);
  const ownResult = (notes: string[]) =>
    "fetched" in primary
      ? result(request, { source: first, ...primary.fetched, notes }, false)
      : null;
  if (problem === null || !second) {
    const own = ownResult([]);
    if (own) return own;
    throw new Error(
      `${first.name} gave no NOTAMs for ${icao}: ${problem ?? ""}. Try again later or ${CHECK_OFFICE}.`,
    );
  }
  const fallback = await attempt(second, request);
  if ("fetched" in fallback) {
    const notes = [`${first.name} failed (${problem}); these come from ${second.name}.`];
    return result(request, { source: second, ...fallback.fetched, notes }, true);
  }
  const own = ownResult([`${second.name} failed too (${fallback.failure}).`]);
  if (own) return own;
  throw new Error(
    `No NOTAM source answered for ${icao}: ${first.name}: ${problem}; ${second.name}: ${fallback.failure}. Try again later or ${CHECK_OFFICE}.`,
  );
}
