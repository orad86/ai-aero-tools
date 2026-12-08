import { z } from "zod";

export const getAircraftPerformanceInput = z.object({
  aircraftType: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .describe("ICAO type designator (e.g. C172, B738) or model name (e.g. Skyhawk, 737-800)"),
  manufacturer: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .optional()
    .describe("Manufacturer filter for a name search, e.g. Cessna"),
  maxResults: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(10)
    .describe("Most matches to return for a name search"),
});

export type GetAircraftPerformanceInput = z.output<typeof getAircraftPerformanceInput>;
