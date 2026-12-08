// generate_flight_briefing: one briefing document from the flight and the output of other tools.

import { defineTool } from "../../define-tool";
import { NOTAMIFY_HOST } from "../../../utils/notam-api";
import { briefingHtml } from "./html";
import { buildBriefing } from "./logic";
import { GENERATE_FLIGHT_BRIEFING_EXAMPLE, generateFlightBriefingInput } from "./schema";

export const generateFlightBriefingTool = defineTool({
  name: "generate_flight_briefing",
  description:
    "Generate a flight briefing document for a flight given inline: flight summary with the ICAO " +
    "message, METAR/TAF and NOTAMs for each airport (as passed in metarTaf / notams, else fetched; " +
    "NOTAMs sorted critical, operational, informational by Q-code), fuel and compliance, crew notes " +
    "and the ICAO flight plan form. The formattedHtml of the navLog, weightBalance and weatherCharts " +
    "outputs is embedded; sections without data are left out and listed in notes. Returns airports, " +
    "sections, notes and formattedHtml. Pairs well with: get_metar_taf, get_notams, generate_nav_log, " +
    "check_flight_compliance, calculate_weight_balance, generate_weather_charts.",
  input: generateFlightBriefingInput,
  example: GENERATE_FLIGHT_BRIEFING_EXAMPLE,
  optionalEnv: ["NOTAMIFY_API_KEY", "AERO_CACHE_DYNAMODB_TABLE"],
  network: ["aviationweather.gov", NOTAMIFY_HOST, "notams.online"],
  run: async (input) => {
    const result = await buildBriefing(input);
    return { ...result, formattedHtml: briefingHtml(input, result) };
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
