// get_notams: NOTAMs in force for an airport or FIR.

import { defineTool } from "../../define-tool";
import { NOTAMIFY_HOST } from "../../../utils/notam-api";
import { getNotams } from "./logic";
import { getNotamsInput } from "./schema";

export const getNotamsTool = defineTool({
  name: "get_notams",
  description:
    "Get the NOTAMs in force for an airport or FIR/UIR by ICAO code (e.g. LLBG, LLLL). Uses Notamify " +
    "when NOTAMIFY_API_KEY is set, else notams.online, each falling back to the other. Returns " +
    "notams[] with id, location, qcode, startUtc, endUtc, isPermanent, text, summary (Notamify only) " +
    "and geo (centre, radius, polygon and altitude bounds parsed from the Q-line and text), plus the " +
    "source and isPossiblyIncomplete. Pairs well with: get_airport, render_notam_map.",
  input: getNotamsInput,
  example: { icao: "LLBG" },
  optionalEnv: ["NOTAMIFY_API_KEY", "AERO_CACHE_DYNAMODB_TABLE"],
  network: [NOTAMIFY_HOST, "notams.online"],
  run: (input) => getNotams(input),
});

export { getNotamsInput, type GetNotamsInput } from "./schema";
export type { NotamsResult } from "./logic";
export type { Notam } from "./normalize";
