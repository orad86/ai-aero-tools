import { z } from "zod";

export const RUNWAY_LIGHTING = ["high_intensity", "other", "none"] as const;
export const LIGHT_PERIODS = ["day", "night"] as const;

export type RunwayLighting = (typeof RUNWAY_LIGHTING)[number];
export type LightPeriod = (typeof LIGHT_PERIODS)[number];

export const calculateRvrConversionInput = z
  .object({
    visibilityM: z
      .number()
      .min(0)
      .max(10_000)
      .optional()
      .describe(
        "Reported meteorological visibility, metres (METAR 9999 means 10 km or more); returns cmvM",
      ),
    requiredRvrM: z
      .number()
      .min(0)
      .max(10_000)
      .optional()
      .describe("RVR minimum of the approach, metres; returns minimumVisibilityM"),
    lighting: z
      .enum(RUNWAY_LIGHTING)
      .describe(
        "Lighting in operation: high_intensity (high intensity approach and runway lighting), other (any other lighting installation), none",
      ),
    period: z.enum(LIGHT_PERIODS).describe("day or night"),
  })
  .refine((input) => input.visibilityM !== undefined || input.requiredRvrM !== undefined, {
    error: "Give visibilityM, requiredRvrM, or both",
    path: ["visibilityM"],
  });

export type CalculateRvrConversionInput = z.output<typeof calculateRvrConversionInput>;
