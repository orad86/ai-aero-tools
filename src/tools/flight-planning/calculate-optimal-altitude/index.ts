// calculate_optimal_altitude: compare cruise levels by wind-corrected ground speed and fuel.

import { defineTool } from "../../define-tool";
import { calculateOptimalAltitude } from "./logic";
import { calculateOptimalAltitudeInput } from "./schema";

export const calculateOptimalAltitudeTool = defineTool({
  name: "calculate_optimal_altitude",
  description:
    "Compares candidate cruise levels by wind-corrected ground speed and, when fuel flows are given, by nautical miles per pound. " +
    "Inputs: trueCourseDeg, tasKt, levels (flightLevel, windDirectionDeg, windSpeedKt, optional tasKt and fuelFlowPph per level), " +
    "optional routeDistanceNm for trip time and fuel. Returns recommendedFlightLevel, bestForSpeedFlightLevel, " +
    "bestForFuelFlightLevel and per-level headwindKt, crosswindKt, groundSpeedKt, nmPerLb, tripTimeMin, tripFuelLbs. " +
    "Pairs well with: get_winds_aloft, calculate_fuel_profile.",
  input: calculateOptimalAltitudeInput,
  example: {
    trueCourseDeg: 300,
    tasKt: 140,
    routeDistanceNm: 185,
    levels: [
      { flightLevel: 50, windDirectionDeg: 270, windSpeedKt: 10, fuelFlowPph: 62 },
      { flightLevel: 90, windDirectionDeg: 280, windSpeedKt: 25, tasKt: 145, fuelFlowPph: 58 },
    ],
  },
  run: calculateOptimalAltitude,
});

export { calculateOptimalAltitudeInput } from "./schema";
export type { CalculateOptimalAltitudeInput, CruiseLevel } from "./schema";
export type { LevelAnalysis, OptimalAltitudeResult } from "./logic";
