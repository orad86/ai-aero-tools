// get_briefing_changes: TAFs, SIGMETs and NOTAMs compared with an earlier briefing.

import { NOTAMIFY_HOST } from "../../../utils/notam-api";
import { SKYLINK_HOST, SKYLINK_KEY_ENV } from "../../../utils/notam/skylink";
import { AVIATION_WEATHER_HOST } from "../../../utils/weather/aviation-weather";
import { defineTool } from "../../define-tool";
import { getBriefingChanges } from "./logic";
import { getBriefingChangesInput } from "./schema";

export const getBriefingChangesTool = defineTool({
  name: "get_briefing_changes",
  description:
    "Compares the current TAFs, SIGMETs and NOTAMs with those of an earlier briefing. Inputs: icaos (airports), " +
    "sinceUtc, optional firIcaos, routePoints and sigmetRadiusNm (SIGMETs along the route), previousNotams (notamIds of " +
    "an earlier answer; without it NOTAMs are not compared) and flight (filters new NOTAMs). Returns hasChanges (null " +
    "when something could not be compared), tafs (status and the differences that meet the ICAO criteria for amending a " +
    "TAF), sigmets (new, renewed, ended, expired), notams (new, gone), notamIds, reportIssues (missing or overdue METAR " +
    "and TAF) and unavailable. Pairs well with: get_notams, get_metar_taf, generate_flight_briefing.",
  input: getBriefingChangesInput,
  example: { icaos: ["LLBG", "LGAV"], sinceUtc: "2026-12-29T06:00:00Z" },
  optionalEnv: [SKYLINK_KEY_ENV, "NOTAMIFY_API_KEY"],
  network: [AVIATION_WEATHER_HOST, SKYLINK_HOST, NOTAMIFY_HOST],
  run: (input) => getBriefingChanges(input),
});

export { getBriefingChangesInput, type GetBriefingChangesInput } from "./schema";
export type { BriefingChangesResult } from "./logic";
