// get_notams: current NOTAMs from Notamify (with NOTAMIFY_API_KEY) or notams.online, each the
// fallback of the other. An empty answer after the first source failed is flagged, since it may
// mean "not fetched" rather than "none in force".

import { getNotams as fetchNotamify } from "../../../utils/notam-api";
import { scrapeNotamsFromBigorre } from "../../../utils/notam/notam-scraper";
import { fromNotamify, fromNotamsOnline, type Notam } from "./normalize";
import type { GetNotamsInput } from "./schema";

type SourceName = "Notamify" | "notams.online";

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
  fetch: (icao: string) => Promise<Notam[]>;
}

const NOTAMIFY: Source = {
  name: "Notamify",
  fetch: async (icao) => (await fetchNotamify(icao)).map(fromNotamify),
};
const NOTAMS_ONLINE: Source = {
  name: "notams.online",
  fetch: async (icao) => (await scrapeNotamsFromBigorre(icao)).map(fromNotamsOnline),
};

function sourceOrder(preferred: GetNotamsInput["preferredSource"]): [Source, Source] {
  const notamifyFirst =
    preferred === "notamify" || (preferred === "auto" && Boolean(process.env.NOTAMIFY_API_KEY));
  return notamifyFirst ? [NOTAMIFY, NOTAMS_ONLINE] : [NOTAMS_ONLINE, NOTAMIFY];
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** NOTAMs in force for the location, from the first source that answers. */
export async function getNotams(input: GetNotamsInput): Promise<NotamsResult> {
  const [first, second] = sourceOrder(input.preferredSource);
  let firstFailure: string;
  try {
    const notams = await first.fetch(input.icao);
    return {
      icao: input.icao,
      source: first.name,
      count: notams.length,
      notams,
      isPossiblyIncomplete: false,
      notes: [],
    };
  } catch (error) {
    firstFailure = reasonOf(error);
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
  return {
    icao: input.icao,
    source: second.name,
    count: notams.length,
    notams,
    isPossiblyIncomplete,
    notes,
  };
}
