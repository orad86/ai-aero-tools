import { z } from "zod";

import {
  degrees,
  feet,
  identifier,
  knots,
  latitude,
  longitude,
  positiveKnots,
} from "../shared/schemas";

export const glideAirport = z.object({
  icao: identifier.describe("Airport identifier, e.g. LLHZ"),
  name: z.string().max(120).optional().describe("Airport name"),
  latitude,
  longitude,
  elevationFt: feet("Field elevation, feet MSL"),
  longestRunwayFt: feet("Longest runway, feet", 0, 20_000).optional(),
});

export type GlideAirport = z.infer<typeof glideAirport>;

export const calculateGlideRangeInput = z
  .object({
    latitude,
    longitude,
    altitudeFt: feet("Current altitude, feet MSL", 0),
    glideRatio: z.number().positive().max(100).describe("Glide ratio, e.g. 9 for 9:1"),
    bestGlideSpeedKt: positiveKnots("Best-glide true airspeed, knots", 400)
      .optional()
      .describe("Best-glide true airspeed, knots. Needed for glide time and for wind"),
    windDirectionDeg: degrees("Wind direction (from), degrees true").optional(),
    windSpeedKt: knots("Wind speed, knots", 250).optional(),
    airports: z
      .array(glideAirport)
      .max(200)
      .default([])
      .describe("Candidate airports to test for reach"),
  })
  .refine((input) => (input.windDirectionDeg === undefined) === (input.windSpeedKt === undefined), {
    error: "windDirectionDeg and windSpeedKt go together: give both or neither",
    path: ["windSpeedKt"],
  })
  .refine((input) => input.windSpeedKt === undefined || input.bestGlideSpeedKt !== undefined, {
    error: "wind needs bestGlideSpeedKt (the wind's effect depends on the airspeed)",
    path: ["bestGlideSpeedKt"],
  });

export type CalculateGlideRangeInput = z.output<typeof calculateGlideRangeInput>;
