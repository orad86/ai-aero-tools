// get_notams: NOTAMs in force and upcoming for an airport or FIR.

import { defineTool } from "../../define-tool";
import { NOTAMIFY_HOST } from "../../../utils/notam-api";
import { SKYLINK_HOST, SKYLINK_KEY_ENV } from "../../../utils/notam/skylink";
import { getNotams } from "./logic";
import { getNotamsInput } from "./schema";

export const getNotamsTool = defineTool({
  name: "get_notams",
  description:
    "Get the NOTAMs in force and upcoming for an airport or FIR/UIR by ICAO code (e.g. LLBG, LLLL). Needs " +
    "SKYLINK_NOTAM_API_KEY (SkyLink, FAA SWIM feed: worldwide where the FAA receives them, " +
    "strongest in the US) or NOTAMIFY_API_KEY; with both, the second is the fallback. An airport " +
    "answer from SkyLink includes its FIR's NOTAMs (see each NOTAM's location). Returns notams[] " +
    "with id, location, qcode, category (critical, operational or informational, from the ICAO " +
    "NOTAM code), startUtc, endUtc, isPermanent, isUpcoming (not started yet), " +
    "schedule (active hours or days), text, summary (Notamify only) and geo (centre, radius, polygon and altitude bounds parsed from the Q-line and text), plus the " +
    "source and isPossiblyIncomplete (stale feed, failed source or an empty SkyLink answer), and totalCount and countsByCategory of the whole set. " +
    "For one flight, give flight (airports, routePoints, times, cruiseAltitudeFt): NOTAMs whose time, position or " +
    "level can't match move to dropped[] with their category and the reason; the rest carry relevance (airport_outage, affects_route, " +
    "not_ruled_out, other) and reason, most relevant first. One location per call: also call for each other airport and each FIR crossed. Busy " +
    "airports and FIRs return hundreds: categories, maxResults (critical first; isTruncated) and " +
    "compact (no geo, text cut to 200 characters) shrink the answer. Pairs well with: get_airport, find_enroute_route, render_notam_map.",
  input: getNotamsInput,
  example: { icao: "LHBP", categories: ["critical", "operational"], maxResults: 30, compact: true },
  requiresEnv: [`${SKYLINK_KEY_ENV}|NOTAMIFY_API_KEY`],
  optionalEnv: ["AERO_CACHE_DYNAMODB_TABLE"],
  network: [SKYLINK_HOST, NOTAMIFY_HOST],
  run: (input) => getNotams(input),
});

export { getNotamsInput, type GetNotamsInput } from "./schema";
export type { NotamsResult } from "./logic";
export type { Notam } from "./normalize";
export type { DroppedNotam, RelevanceCounts } from "./flight-filter";
export type { CategorizedNotam, CompactNotam, CategoryCounts } from "./shape";
