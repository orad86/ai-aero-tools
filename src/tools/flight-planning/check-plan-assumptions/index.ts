// check_plan_assumptions: what a flight plan depends on, checked against the TAF, NOTAMs and SIGMETs.

import { NOTAMIFY_HOST } from "../../../utils/notam-api";
import { SKYLINK_HOST, SKYLINK_KEY_ENV } from "../../../utils/notam/skylink";
import { AVIATION_WEATHER_HOST } from "../../../utils/weather/aviation-weather";
import { defineTool } from "../../define-tool";
import { checkPlanAssumptions } from "./logic";
import { checkPlanAssumptionsInput } from "./schema";

export const checkPlanAssumptionsTool = defineTool({
  name: "check_plan_assumptions",
  description:
    "Checks whether the assumptions behind a flight plan still hold, each with the caller's own limits and time window. " +
    "Input: assumptions[], each with a type: weather_minima (TAF ceiling and visibility), runway_wind (TAF crosswind and " +
    "tailwind on a runway), facility_available (no NOTAM against a runway, ILS or navaid), no_sigmet (none on a route at a " +
    "level) or other (free text, always unknown). Returns results[] with status holds, at_risk (a TEMPO or PROB group, a " +
    "variable wind, or a NOTAM that restricts it: read its text, since a runway open for take-off only is at_risk too), " +
    "broken or unknown (it could not be checked), summary, limits (the worst forecast value in the window, its margin and " +
    "the hours it is forecast for; a null value means no ceiling, or visibility of 10 km or more) and evidence quoted as " +
    "issued. No go / no-go verdict. Pairs well with: get_briefing_changes, compare_diversions, get_notams.",
  input: checkPlanAssumptionsInput,
  example: {
    assumptions: [
      {
        type: "weather_minima",
        label: "Alternate stays above planning minima",
        icao: "LCLK",
        minCeilingFt: 1000,
        minVisibilityM: 5000,
        fromUtc: "2026-12-30T06:00:00Z",
        toUtc: "2026-12-30T08:00:00Z",
      },
      {
        type: "facility_available",
        icao: "LLBG",
        facility: "runway",
        identifier: "26",
        fromUtc: "2026-12-30T04:00:00Z",
        toUtc: "2026-12-30T05:00:00Z",
      },
    ],
  },
  optionalEnv: [SKYLINK_KEY_ENV, "NOTAMIFY_API_KEY"],
  network: [AVIATION_WEATHER_HOST, SKYLINK_HOST, NOTAMIFY_HOST],
  run: (input) => checkPlanAssumptions(input),
});

export { checkPlanAssumptionsInput, type CheckPlanAssumptionsInput } from "./schema";
export type { AssumptionResult, PlanAssumptionsResult } from "./logic";
export type { AssumptionStatus, Evidence, ForecastValue, LimitCheck } from "./types";
