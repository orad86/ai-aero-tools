// get_notams: current NOTAMs from SkyLink (SKYLINK_NOTAM_API_KEY) or Notamify (NOTAMIFY_API_KEY).
// Only sources with a key are tried; when both have one, the second is the fallback of the first.
// An empty answer after the first source failed is flagged, since it may mean "not fetched"
// rather than "none in force".

import { getNotams as fetchNotamify } from "../../../utils/notam-api";
import { fetchSkylinkNotams, SKYLINK_KEY_ENV } from "../../../utils/notam/skylink";
import { fromNotamify, fromSkylink, type Notam } from "./normalize";
import type { GetNotamsInput } from "./schema";

type SourceName = "SkyLink" | "Notamify";

export interface NotamsResult {
  icao: string;
  source: SourceName;
  count: number;
  notams: Notam[];
  /** True when the preferred source failed and the fallback found none: NOTAMs may be missing. */
  isPossiblyIncomplete: boolean;
  notes: string[];
}

interface Source {
  name: SourceName;
  keyEnv: string;
  fetch: (icao: string) => Promise<Notam[]>;
}

const SKYLINK: Source = {
  name: "SkyLink",
  keyEnv: SKYLINK_KEY_ENV,
  fetch: async (icao) => (await fetchSkylinkNotams(icao)).map(fromSkylink),
};
const NOTAMIFY: Source = {
  name: "Notamify",
  keyEnv: "NOTAMIFY_API_KEY",
  fetch: async (icao) => (await fetchNotamify(icao)).map(fromNotamify),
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
function otherLocationNote(icao: string, notams: Notam[]): string[] {
  const others = notams.filter((notam) => notam.location && notam.location !== icao);
  if (others.length === 0) return [];
  const locations = [...new Set(others.map((notam) => notam.location))].join(", ");
  return [
    `${String(others.length)} of these ${others.length === 1 ? "is" : "are"} filed for ${locations} (usually the FIR the airport lies in), not ${icao} itself: see each NOTAM's location.`,
  ];
}

interface Answer {
  source: Source;
  notams: Notam[];
  isPossiblyIncomplete: boolean;
  notes: string[];
}

function result(icao: string, answer: Answer): NotamsResult {
  const { source, notams, isPossiblyIncomplete } = answer;
  const notes = [...answer.notes, ...otherLocationNote(icao, notams)];
  return { icao, source: source.name, count: notams.length, notams, isPossiblyIncomplete, notes };
}

/** NOTAMs in force for the location, from the first configured source that answers. */
export async function getNotams(input: GetNotamsInput): Promise<NotamsResult> {
  const [first, second] = configuredSources(input.preferredSource);
  if (!first) throw new Error("No NOTAM source is configured");
  let firstFailure: string;
  try {
    const notams = await first.fetch(input.icao);
    return result(input.icao, { source: first, notams, isPossiblyIncomplete: false, notes: [] });
  } catch (error) {
    firstFailure = reasonOf(error);
    if (!second) {
      throw new Error(
        `${first.name} gave no NOTAMs for ${input.icao}: ${firstFailure}. Try again later or check an official NOTAM office.`,
      );
    }
  }
  let notams: Notam[];
  try {
    notams = await second.fetch(input.icao);
  } catch (error) {
    throw new Error(
      `No NOTAM source answered for ${input.icao}: ${first.name}: ${firstFailure}; ${second.name}: ${reasonOf(error)}. Try again later or check an official NOTAM office.`,
    );
  }
  const isPossiblyIncomplete = notams.length === 0;
  const notes = [
    `${first.name} failed (${firstFailure}); these come from ${second.name}.`,
    ...(isPossiblyIncomplete
      ? [
          "The fallback found none, which may mean missing data rather than no NOTAMs: check an official source before flight.",
        ]
      : []),
  ];
  return result(input.icao, { source: second, notams, isPossiblyIncomplete, notes });
}
