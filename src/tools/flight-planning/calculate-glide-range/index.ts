// calculate_glide_range: engine-out glide range and which airports are in reach.

import { defineTool } from "../../define-tool";
import { calculateGlideRange } from "./logic";
import { calculateGlideRangeInput } from "./schema";

export const calculateGlideRangeTool = defineTool({
  name: "calculate_glide_range",
  description:
    "Engine-out glide range from a position and altitude, and which candidate airports are in reach. " +
    "Inputs: latitude, longitude, altitudeFt (MSL), glideRatio, optional bestGlideSpeedKt (glide time) and wind " +
    "(windDirectionDeg + windSpeedKt, needs bestGlideSpeedKt), airports with elevationFt. " +
    "Returns stillAirRangeNm (from altitudeFt to sea level; overstates the range over high ground), " +
    "rangeWithWindNm, glideTimeMin, reachableAirports / unreachableAirports (judged on height above each field; " +
    "distanceNm, bearingDeg, marginNm, arrivalHeightFt, headwindKt) and nearestReachable. " +
    "Pairs well with: find_nearby_airports, get_airport.",
  input: calculateGlideRangeInput,
  example: {
    latitude: 32.5,
    longitude: 34.95,
    altitudeFt: 14000,
    glideRatio: 9,
    bestGlideSpeedKt: 70,
    windDirectionDeg: 270,
    windSpeedKt: 15,
    airports: [
      { icao: "LLHZ", latitude: 32.1803, longitude: 34.8347, elevationFt: 115 },
      { icao: "LLHA", latitude: 32.8094, longitude: 35.0431, elevationFt: 28 },
    ],
  },
  run: calculateGlideRange,
});

export { calculateGlideRangeInput } from "./schema";
export type { CalculateGlideRangeInput, GlideAirport } from "./schema";
export type { AirportReach, GlideRangeResult } from "./logic";
