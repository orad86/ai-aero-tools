import { z } from "zod";

export const detectWeatherHazardsInput = z.object({
  icao: z
    .string()
    .regex(/^[A-Za-z0-9]{4}$/)
    .transform((value) => value.toUpperCase())
    .describe("Airport ICAO code with a weather station, e.g. LLBG"),
  radiusNm: z
    .number()
    .min(10)
    .max(300)
    .default(100)
    .describe(
      "Radius for SIGMETs and pilot reports around the airport, nautical miles (10-300, default 100)",
    ),
  pirepHistoryHr: z
    .number()
    .int()
    .min(1)
    .max(12)
    .default(3)
    .describe("Hours of pilot reports to consider (1-12, default 3)"),
});

export type DetectWeatherHazardsInput = z.output<typeof detectWeatherHazardsInput>;
