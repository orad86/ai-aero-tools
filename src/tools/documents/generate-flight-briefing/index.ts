// generate_flight_briefing: one briefing document from the flight and the output of other tools.

import { defineTool } from "../../define-tool";
import { CHART_ALLOWED_DOMAINS } from "../../../utils/weather/chart-image";
import { NOTAMIFY_HOST } from "../../../utils/notam-api";
import { SKYLINK_HOST, SKYLINK_KEY_ENV } from "../../../utils/notam/skylink";
import { OPEN_METEO_HOST } from "../../../utils/weather/open-meteo";
import { briefingHtml } from "./html";
import { buildBriefing } from "./logic";
import { GENERATE_FLIGHT_BRIEFING_EXAMPLE, generateFlightBriefingInput } from "./schema";

export const generateFlightBriefingTool = defineTool({
  name: "generate_flight_briefing",
  description:
    "Generate a complete flight briefing document for a flight given inline. From the aircraft type, " +
    "date/time and route alone it computes: the navigation log (route string expanded from the bundled " +
    "airway data, GFS winds and temperatures per leg at each altitude, times), fuel (contingency, alternate and " +
    "final reserve from fuelPlan or defaults), with the type's typical cruise fuel flow and the original " +
    "climb and descent defaults unless performance gives the cruise power setting (powerSetting, tasKt, " +
    "fuelFlowPph), climb, descent or airport elevations, weight and balance " +
    "(the type's built-in profile, verified or typical, changed by loading.profileOverrides, with the " +
    "takeoff and landing condition, from loading), METAR/TAF and NOTAMs per airport (en-route alternates from Field 18 RALT/ too), " +
    "SIGWX and wind/temperature charts (Europe and the Middle East, else the WAFS area of the flight), crew notes and the ICAO flight plan form. " +
    "Every section is in it unless excludeSections leaves it out. Outputs of other tools passed in (metarTaf, notams, navLog, " +
    "compliance, weightBalance, weatherCharts) are used instead of fetching or computing; pet (calculate_pet), oceanicTrack " +
    "(a get_oceanic_tracks track) and countriesCrossed (find_enroute_route) add an oceanic and diversions section. missingData " +
    "lists what the user could supply, each with an ask phrase: isRequired items left a section " +
    "incomplete (also in incompleteSections), the others replaced a typical or default value; ask the " +
    "user for them and generate the briefing again with the answers. Returns airports, sections, " +
    "incompleteSections, missingData, navLog, fuel, weightBalance, notes and formattedHtml. Pairs well " +
    "with: get_metar_taf, get_notams, check_flight_compliance, calculate_weight_balance, generate_nav_log, calculate_pet, get_oceanic_tracks.",
  input: generateFlightBriefingInput,
  example: GENERATE_FLIGHT_BRIEFING_EXAMPLE,
  optionalEnv: [SKYLINK_KEY_ENV, "NOTAMIFY_API_KEY", "AERO_CACHE_DYNAMODB_TABLE"],
  network: [
    ...new Set([
      "aviationweather.gov",
      SKYLINK_HOST,
      NOTAMIFY_HOST,
      OPEN_METEO_HOST,
      ...CHART_ALLOWED_DOMAINS,
    ]),
  ],
  run: async (input) => {
    const briefing = await buildBriefing(input);
    return { ...briefing.result, formattedHtml: briefingHtml(input, briefing) };
  },
});

export {
  BRIEFING_SECTIONS,
  generateFlightBriefingInput,
  type BriefingSection,
  type GenerateFlightBriefingInput,
} from "./schema";
export type { BriefingResult } from "./logic";
export type { BriefingAirport, BriefingNotam } from "./airports";
