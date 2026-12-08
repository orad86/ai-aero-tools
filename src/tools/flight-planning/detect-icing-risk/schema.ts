import { z } from "zod";

import { feet } from "../shared/schemas";

export const ICING_INTENSITIES = ["trace", "light", "moderate", "severe"] as const;
export type IcingIntensity = (typeof ICING_INTENSITIES)[number];

const temperatureC = z.number().min(-90).max(60).describe("Temperature, °C");

export const cloudLayer = z
  .object({
    baseFt: feet("Cloud base, feet MSL", 0),
    topFt: feet("Cloud top, feet MSL", 0),
    coverage: z.enum(["few", "sct", "bkn", "ovc"]).describe("Coverage: few, sct, bkn or ovc"),
    cloudType: z.string().max(4).optional().describe("Cloud type code, e.g. CU, TCU, CB, ST"),
  })
  .refine((layer) => layer.topFt >= layer.baseFt, {
    error: "topFt must not be below baseFt",
    path: ["topFt"],
  });

export type CloudLayer = z.infer<typeof cloudLayer>;

export const detectIcingRiskInput = z.object({
  freezingLevelFt: feet("Freezing level, feet MSL (0 when it is at the surface)", 0),
  cloudLayers: z.array(cloudLayer).max(20).describe("Cloud layers along the route"),
  temperatureProfile: z
    .array(z.object({ altitudeFt: feet("Altitude, feet MSL"), temperatureC }))
    .max(100)
    .default([])
    .describe(
      "Temperatures aloft. Without them, temperatures follow 2 °C per 1000 ft from the freezing level",
    ),
  precipitationType: z
    .enum([
      "none",
      "rain",
      "snow",
      "drizzle",
      "freezing_drizzle",
      "freezing_rain",
      "sleet",
      "mixed",
    ])
    .default("none")
    .describe("Precipitation along the route"),
  iceProtection: z
    .enum(["none", "partial", "fiki"])
    .default("none")
    .describe(
      "none; partial (de-ice or anti-ice, not certified for known icing); fiki (certified for flight into known icing)",
    ),
  cruiseAltitudeFt: feet("Planned cruise altitude, feet MSL", 0).optional(),
  pireps: z
    .array(
      z.object({
        altitudeFt: feet("Reported altitude, feet MSL", 0),
        intensity: z.enum(ICING_INTENSITIES),
        iceType: z.enum(["rime", "clear", "mixed"]).default("mixed"),
        location: z.string().max(60).optional(),
      }),
    )
    .max(50)
    .default([])
    .describe("Pilot reports of icing"),
  airmets: z
    .array(z.string().max(2000))
    .max(20)
    .default([])
    .describe("Icing AIRMET / SIGMET texts in force"),
});

export type DetectIcingRiskInput = z.output<typeof detectIcingRiskInput>;
