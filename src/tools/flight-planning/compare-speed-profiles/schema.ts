import { z } from "zod";

import { degrees, knots, pounds, poundsPerHour, positiveKnots } from "../shared/schemas";

export const speedOption = z.object({
  name: z.string().min(1).max(40).describe("Power setting name, e.g. 75% or long-range cruise"),
  tasKt: positiveKnots("True airspeed, knots"),
  fuelFlowPph: poundsPerHour("Fuel flow, pounds per hour"),
});

export const compareSpeedProfilesInput = z
  .object({
    routeDistanceNm: z.number().positive().max(20_000).describe("Route distance, nautical miles"),
    trueCourseDeg: degrees("True course, degrees"),
    speedOptions: z.array(speedOption).min(1).max(20).describe("Cruise options to compare"),
    windDirectionDeg: degrees("Wind direction (from), degrees true").optional(),
    windSpeedKt: knots("Wind speed, knots", 300).optional(),
    fuelOnboardLbs: pounds("Fuel on board, pounds"),
    reserveFuelLbs: pounds("Fuel that must remain on landing, pounds"),
  })
  .refine((input) => (input.windDirectionDeg === undefined) === (input.windSpeedKt === undefined), {
    error: "windDirectionDeg and windSpeedKt go together: give both or neither",
    path: ["windSpeedKt"],
  });

export type CompareSpeedProfilesInput = z.output<typeof compareSpeedProfilesInput>;
