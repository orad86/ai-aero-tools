// calculate_fuel_profile: climb / cruise / descent fuel, time and top-of-climb / top-of-descent.

import { defineTool } from "../../define-tool";
import { calculateFuelProfile } from "./logic";
import { calculateFuelProfileInput } from "./schema";

export const calculateFuelProfileTool = defineTool({
  name: "calculate_fuel_profile",
  description:
    "Climb, cruise and descent fuel and time for a route, with top-of-climb and top-of-descent distances; " +
    "on a short route it finds the highest altitude the distance allows. " +
    "Inputs: routeDistanceNm, cruiseAltitudeFt, departureElevationFt, destinationElevationFt, performance " +
    "(climb / cruise / descent rates in fpm, speeds in kt, fuel flows in pph), optional cruiseSegments for step climbs " +
    "(fromNm, fuelFlowPph, speedKt, altitudeFt: each later segment at its own flow; level changes taken as instant). " +
    "Speeds are used as ground speeds. " +
    "Returns phases (distanceNm, timeMin, fuelLbs), totalFuelLbs, totalTimeMin, topOfClimbNm, topOfDescentNm, " +
    "topAltitudeFt, isCruiseAltitudeReached. Pairs well with: calculate_optimal_altitude, check_flight_compliance.",
  input: calculateFuelProfileInput,
  example: {
    routeDistanceNm: 185,
    cruiseAltitudeFt: 9000,
    departureElevationFt: 135,
    destinationElevationFt: 8,
    performance: {
      climbRateFpm: 700,
      climbSpeedKt: 90,
      climbFuelFlowPph: 90,
      cruiseSpeedKt: 140,
      cruiseFuelFlowPph: 60,
      descentRateFpm: 500,
      descentSpeedKt: 150,
      descentFuelFlowPph: 40,
    },
  },
  run: calculateFuelProfile,
});

export { calculateFuelProfileInput } from "./schema";
export type { CalculateFuelProfileInput } from "./schema";
export type { FlightPhase, FuelProfileResult } from "./logic";
