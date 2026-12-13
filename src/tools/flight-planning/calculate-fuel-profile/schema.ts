import { z } from "zod";

import { feet, poundsPerHour, positiveKnots } from "../shared/schemas";

const feetPerMinute = (description: string) =>
  z.number().positive().max(10_000).describe(description);

export const calculateFuelProfileInput = z
  .object({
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
    cruiseSegments: z
      .array(
        z.object({
          fromNm: z
            .number()
            .positive()
            .max(20_000)
            .describe("Where this segment starts, nautical miles from departure"),
          fuelFlowPph: poundsPerHour("Cruise fuel flow from here on, pounds per hour"),
          speedKt: positiveKnots(
            "Cruise ground speed from here on, knots. Default: the previous one",
          ).optional(),
          altitudeFt: feet(
            "Cruise altitude from here on, feet MSL. Default: the previous one",
            0,
          ).optional(),
        }),
      )
      .min(1)
      .max(10)
      .optional()
      .describe(
        "Step climbs and later cruise conditions, in route order: from fromNm on, cruise at these figures. " +
          "The level change is taken as instant (its climb fuel is not planned); the descent starts from the last altitude. " +
          "Omit: one cruise at performance.cruise*",
      ),
  })
  .refine(
    (input) =>
      (input.cruiseSegments ?? []).every(
        (segment, index, all) => index === 0 || segment.fromNm > (all[index - 1]?.fromNm ?? 0),
      ),
    {
      error: "cruiseSegments must be in route order (fromNm increasing)",
      path: ["cruiseSegments"],
    },
  );

export type CalculateFuelProfileInput = z.output<typeof calculateFuelProfileInput>;
