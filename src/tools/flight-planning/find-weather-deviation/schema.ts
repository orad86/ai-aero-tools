import { z } from "zod";

import {
  flightLevel,
  latitude,
  longitude,
  nauticalMiles,
  positiveKnots,
  routePoints,
} from "../shared/schemas";

export const HAZARD_TYPES = ["convection", "turbulence", "icing", "volcanic_ash", "other"] as const;
export const SEVERITIES = ["light", "moderate", "severe", "extreme"] as const;

export const hazardArea = z
  .object({
    latitude,
    longitude,
    radiusNm: z.number().positive().max(500).describe("Hazard radius, nautical miles"),
    hazardType: z.enum(HAZARD_TYPES),
    severity: z.enum(SEVERITIES),
    minFlightLevel: flightLevel("Lowest level affected (omit for surface)").optional(),
    maxFlightLevel: flightLevel("Highest level affected (omit for no top)").optional(),
    description: z.string().max(200).optional(),
  })
  .refine((hazard) => (hazard.minFlightLevel ?? 0) <= (hazard.maxFlightLevel ?? 600), {
    error: "minFlightLevel must not be above maxFlightLevel",
    path: ["minFlightLevel"],
  });

export type HazardArea = z.infer<typeof hazardArea>;

export const findWeatherDeviationInput = z.object({
  routePoints,
  cruiseFlightLevel: flightLevel("Planned cruise flight level, e.g. 120"),
  hazards: z.array(hazardArea).max(50).describe("Hazard areas as circles"),
  maxDeviationNm: nauticalMiles("Largest lateral deviation allowed, nautical miles", 500).default(
    50,
  ),
  clearanceNm: nauticalMiles("Margin to keep outside each hazard, nautical miles", 100).default(5),
  minFlightLevel: flightLevel("Lowest level you may use, for an altitude alternative").optional(),
  maxFlightLevel: flightLevel("Highest level you may use, for an altitude alternative").optional(),
  groundSpeedKt: positiveKnots("Ground speed, knots (adds the extra time)").optional(),
});

export type FindWeatherDeviationInput = z.output<typeof findWeatherDeviationInput>;
