import { z } from "zod";

import { icaoSchema } from "../shared/schema";

export const getRunwayInUseInput = z.object({
  icao: icaoSchema.describe("Airport ICAO code, e.g. LLBG"),
  metar: z
    .string()
    .trim()
    .min(10)
    .max(1000)
    .optional()
    .describe("Raw METAR for the wind. Default: the latest from aviationweather.gov"),
});

export type GetRunwayInUseInput = z.output<typeof getRunwayInUseInput>;
