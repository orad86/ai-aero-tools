// generate_flight_plan: the ICAO FPL message and a printable ICAO flight plan form.

import { defineTool } from "../../define-tool";
import { flightPlanHtml } from "./html";
import { buildFlightPlan } from "./logic";
import { GENERATE_FLIGHT_PLAN_EXAMPLE, generateFlightPlanInput } from "./schema";

export const generateFlightPlanTool = defineTool({
  name: "generate_flight_plan",
  description:
    "Generate an ICAO flight plan (ICAO Doc 4444) from a flight given inline: aircraft, rules, " +
    "aerodromes, off-block time, speed, level, route, EET, alternates, Field 18 and Field 19. Returns " +
    "icaoMessage (the FPL message, or null with missingFields until every mandatory field is given), " +
    "otherInformation (Field 18 with DOF/ and REG/ added) and formattedHtml (the printable form). Nothing " +
    "is filed. Pairs well with: find_enroute_route, generate_nav_log, generate_flight_briefing.",
  input: generateFlightPlanInput,
  example: GENERATE_FLIGHT_PLAN_EXAMPLE,
  run: (input) => ({
    ...buildFlightPlan(input),
    formattedHtml: flightPlanHtml(input.flight, input.includeSupplementary),
  }),
});

export { generateFlightPlanInput, type GenerateFlightPlanInput } from "./schema";
export type { FlightPlanResult } from "./logic";
