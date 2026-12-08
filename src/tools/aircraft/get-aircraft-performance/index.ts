// get_aircraft_performance: type characteristics (FAA) and performance (API Ninjas, optional).

import { defineTool } from "../../define-tool";
import { getAircraftPerformance } from "./logic";
import { getAircraftPerformanceInput } from "./schema";

export const getAircraftPerformanceTool = defineTool({
  name: "get_aircraft_performance",
  description:
    "Aircraft type characteristics from the bundled FAA Aircraft Characteristics Database (388 types: approach " +
    "speed and category, wake category, MTOW / MLW, dimensions, engines), plus cruise speed, range, ceiling and " +
    "field lengths from API Ninjas when API_NINJAS_KEY is set. Inputs: aircraftType (ICAO designator such as " +
    "B738, or a model name), optional manufacturer and maxResults. Returns matches (camelCase fields with units, " +
    "performanceVariants: each variant API Ninjas lists for the type, named), summaries, notes and data " +
    "provenance. Sourced data only, no estimates. " +
    "Pairs well with: calculate_weight_balance, calculate_fuel_profile.",
  input: getAircraftPerformanceInput,
  example: { aircraftType: "C172" },
  optionalEnv: ["API_NINJAS_KEY"],
  network: ["api.api-ninjas.com"],
  run: getAircraftPerformance,
});

export { getAircraftPerformanceInput, type GetAircraftPerformanceInput } from "./schema";
export type { AircraftPerformanceResult, AircraftSpec } from "./logic";
export type { PerformanceData } from "./api-ninjas";
