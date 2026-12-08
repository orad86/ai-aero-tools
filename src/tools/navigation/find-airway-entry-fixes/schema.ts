import { z } from "zod";

import { icaoSchema } from "../shared/schema";

export const findAirwayEntryFixesInput = z
  .object({
    destinationIcao: icaoSchema.describe("Destination airport ICAO code, e.g. LGAV"),
    departureIcao: icaoSchema
      .optional()
      .describe("Departure airport ICAO code: prefer fixes on its side, e.g. LCLK"),
    maxResults: z
      .number()
      .int()
      .min(1)
      .max(20)
      .default(5)
      .describe("Most fixes returned (1-20, default 5)"),
  })
  .refine((input) => input.departureIcao !== input.destinationIcao, {
    error: "departureIcao and destinationIcao are the same airport",
    path: ["departureIcao"],
  });

export type FindAirwayEntryFixesInput = z.output<typeof findAirwayEntryFixesInput>;
