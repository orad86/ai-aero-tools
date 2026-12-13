import { z } from "zod";

export const getMetarTafInput = z.object({
  icao: z
    .string()
    .regex(/^[A-Za-z0-9]{4}$/)
    .transform((value) => value.toUpperCase())
    .describe("Airport ICAO code with a weather station, e.g. LLBG"),
  metarHistoryHr: z
    .number()
    .int()
    .min(1)
    .max(24)
    .default(1)
    .describe(
      "Hours of METAR history, newest first (1-24, default 1). The latest METAR is always returned, even when just over an hour old (hourly stations)",
    ),
});

export type GetMetarTafInput = z.output<typeof getMetarTafInput>;
