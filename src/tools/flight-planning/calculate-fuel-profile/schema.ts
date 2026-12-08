import { z } from "zod";

import { feet, poundsPerHour, positiveKnots } from "../shared/schemas";

const feetPerMinute = (description: string) =>
  z.number().positive().max(10_000).describe(description);

export const calculateFuelProfileInput = z.object({
  routeDistanceNm: z.number().positive().max(20_000).describe("Route distance, nautical miles"),
  cruiseAltitudeFt: feet("Planned cruise altitude, feet MSL", 0),
  departureElevationFt: feet("Departure elevation, feet MSL"),
  destinationElevationFt: feet("Destination elevation, feet MSL"),
  performance: z
    .object({
      climbRateFpm: feetPerMinute("Average climb rate, feet per minute"),
      climbSpeedKt: positiveKnots("Average ground speed in the climb, knots (TAS in still air)"),
      climbFuelFlowPph: poundsPerHour("Climb fuel flow, pounds per hour"),
      cruiseSpeedKt: positiveKnots("Cruise ground speed, knots (TAS in still air)"),
      cruiseFuelFlowPph: poundsPerHour("Cruise fuel flow, pounds per hour"),
      descentRateFpm: feetPerMinute("Average descent rate, feet per minute"),
      descentSpeedKt: positiveKnots(
        "Average ground speed in the descent, knots (TAS in still air)",
      ),
      descentFuelFlowPph: poundsPerHour("Descent fuel flow, pounds per hour"),
    })
    .describe("Aircraft performance for each phase, from the POH or AFM"),
});

export type CalculateFuelProfileInput = z.output<typeof calculateFuelProfileInput>;
