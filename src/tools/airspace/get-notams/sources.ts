// The NOTAM sources: SkyLink (SKYLINK_NOTAM_API_KEY) and Notamify (NOTAMIFY_API_KEY). Only sources
// with a key are tried; when both have one, the second is the fallback of the first, also when the
// first answers nothing from a stale or unavailable feed.

import { fetchNotamifyNotams } from "../../../utils/notam-api";
import { fetchSkylinkNotams, SKYLINK_KEY_ENV } from "../../../utils/notam/skylink";
import { fromNotamify, fromSkylink, type Notam } from "./normalize";
import type { GetNotamsInput } from "./schema";

export const SOURCE_NAMES = ["SkyLink", "Notamify"] as const;
export type SourceName = (typeof SOURCE_NAMES)[number];

export interface NotamQuery {
  icao: string;
  preferredSource: GetNotamsInput["preferredSource"];
  /** NOTAMs from now to at least this time (default: what the source gives without a period). */
  untilMs?: number | undefined;
  /** Ask the source even when the persistent cache holds an answer. */
  isCacheSkipped?: boolean;
}

export interface LoadedNotams {
  source: SourceName;
  notams: Notam[];
  /** A stale or unavailable feed, or a failed source and an empty fallback. */
  isPossiblyIncomplete: boolean;
  /** Failures, feed problems and limits of the source. */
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
  fetch: (query: NotamQuery) => Promise<Fetched>;
  /** A limit of this source's answers. */
  limitNote?: (untilMs?: number) => string;
}

const SKYLINK: Source = {
  name: "SkyLink",
  keyEnv: SKYLINK_KEY_ENV,
  fetch: async ({ icao }) => {
    const { notams, feedProblem } = await fetchSkylinkNotams(icao);
    return { notams: notams.map(fromSkylink), feedProblem };
  },
};

const NOTAMIFY: Source = {
  name: "Notamify",
  keyEnv: "NOTAMIFY_API_KEY",
  fetch: async ({ icao, untilMs, isCacheSkipped }) => {
    const { notams, feedProblem } = await fetchNotamifyNotams(icao, untilMs, { isCacheSkipped });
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

const CHECK_OFFICIAL = "check an official source before flight.";
const CHECK_OFFICE = "check an official NOTAM office";

interface Answer extends Fetched {
  source: Source;
  /** What failed before this source answered. */
  failures: string[];
  /** An earlier source gave nothing usable. */
  isFallback: boolean;
}

function loadedFrom(answer: Answer, untilMs: number | undefined): LoadedNotams {
  const { source, notams, feedProblem } = answer;
  const isEmptyFallback = answer.isFallback && notams.length === 0;
  return {
    source: source.name,
    notams,
    isPossiblyIncomplete: feedProblem !== null || isEmptyFallback,
    notes: [
      ...answer.failures,
      ...(feedProblem ? [`${feedProblem}: NOTAMs may be missing, ${CHECK_OFFICIAL}`] : []),
      ...(isEmptyFallback
        ? [
            `The fallback found none, which may mean missing data rather than no NOTAMs: ${CHECK_OFFICIAL}`,
          ]
        : []),
      ...(source.limitNote ? [source.limitNote(untilMs)] : []),
    ],
  };
}

type Attempt = { fetched: Fetched } | { failure: string };

async function attempt(source: Source, query: NotamQuery): Promise<Attempt> {
  try {
    return { fetched: await source.fetch(query) };
  } catch (error) {
    return { failure: reasonOf(error) };
  }
}

/** Why the first source's answer is not enough on its own; null when it is. */
function shortfall(tried: Attempt): string | null {
  if ("failure" in tried) return tried.failure;
  return tried.fetched.notams.length === 0 ? tried.fetched.feedProblem : null;
}

/** NOTAMs in force and upcoming for a location, from the first configured source that answers. Throws when none does. */
export async function loadNotams(query: NotamQuery): Promise<LoadedNotams> {
  const { icao, preferredSource, untilMs } = query;
  const [first, second] = configuredSources(preferredSource);
  if (!first) throw new Error("No NOTAM source is configured");
  const primary = await attempt(first, query);
  const problem = shortfall(primary);
  const ownAnswer = (failures: string[]) =>
    "fetched" in primary
      ? loadedFrom({ source: first, ...primary.fetched, failures, isFallback: false }, untilMs)
      : null;
  if (problem === null || !second) {
    const own = ownAnswer([]);
    if (own) return own;
    throw new Error(
      `${first.name} gave no NOTAMs for ${icao}: ${problem ?? ""}. Try again later or ${CHECK_OFFICE}.`,
    );
  }
  const fallback = await attempt(second, query);
  if ("fetched" in fallback) {
    const failures = [`${first.name} failed (${problem}); these come from ${second.name}.`];
    return loadedFrom({ source: second, ...fallback.fetched, failures, isFallback: true }, untilMs);
  }
  const own = ownAnswer([`${second.name} failed too (${fallback.failure}).`]);
  if (own) return own;
  throw new Error(
    `No NOTAM source answered for ${icao}: ${first.name}: ${problem}; ${second.name}: ${fallback.failure}. Try again later or ${CHECK_OFFICE}.`,
  );
}
