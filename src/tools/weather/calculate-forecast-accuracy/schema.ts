import { z } from "zod";

import { icaoSchema } from "../../airspace/shared/schema";

export const DEFAULT_MIN_SAMPLE_COUNT = 100;
export const DEFAULT_MIN_DIRECTION_WIND_KT = 5;

export const calculateForecastAccuracyInput = z.object({
  icao: icaoSchema.describe("Airport ICAO code, e.g. LLBG"),
  startDate: z.iso
    .date()
    .optional()
    .describe("First day compared, YYYY-MM-DD (UTC); default two years up to endDate"),
  endDate: z.iso
    .date()
    .optional()
    .describe("Last day compared, YYYY-MM-DD (UTC), at most 3 years of days; default yesterday"),
  minSampleCount: z
    .number()
    .int()
    .min(1)
    .max(2000)
    .default(DEFAULT_MIN_SAMPLE_COUNT)
    .describe("Hours below which a group is flagged hasFewSamples / hasFewDirectionSamples"),
  minDirectionWindKt: z
    .number()
    .min(1)
    .max(30)
    .default(DEFAULT_MIN_DIRECTION_WIND_KT)
    .describe("Direction is compared only when both winds are at least this strong, knots"),
});

export type CalculateForecastAccuracyInput = z.output<typeof calculateForecastAccuracyInput>;
