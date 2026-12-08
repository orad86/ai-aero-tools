// compare_speed_profiles: trip time and fuel for each cruise power setting.

import { defineTool } from "../../define-tool";
import { compareSpeedProfiles } from "./logic";
import { compareSpeedProfilesInput } from "./schema";

export const compareSpeedProfilesTool = defineTool({
  name: "compare_speed_profiles",
  description:
    "Compares cruise power settings over a route: wind-corrected ground speed, trip time, trip fuel and fuel on landing for each, " +
    "the time-for-fuel trade-off, and a recommendation (fastest option that lands with the reserve plus 10%). " +
    "Inputs: routeDistanceNm, trueCourseDeg, speedOptions (name, tasKt, fuelFlowPph), optional windDirectionDeg + windSpeedKt, " +
    "fuelOnboardLbs, reserveFuelLbs. Returns options (groundSpeedKt, tripTimeMin, tripFuelLbs, fuelOnLandingLbs, nmPerLb, hasReserve), " +
    "minTime, minFuel, recommended, tradeoff. Pairs well with: calculate_optimal_altitude, get_aircraft_performance.",
  input: compareSpeedProfilesInput,
  example: {
    routeDistanceNm: 185,
    trueCourseDeg: 320,
    speedOptions: [
      { name: "75%", tasKt: 140, fuelFlowPph: 60 },
      { name: "55%", tasKt: 118, fuelFlowPph: 42 },
    ],
    windDirectionDeg: 290,
    windSpeedKt: 20,
    fuelOnboardLbs: 240,
    reserveFuelLbs: 45,
  },
  run: compareSpeedProfiles,
});

export { compareSpeedProfilesInput } from "./schema";
export type { CompareSpeedProfilesInput } from "./schema";
export type { SpeedProfile, SpeedProfilesResult } from "./logic";
