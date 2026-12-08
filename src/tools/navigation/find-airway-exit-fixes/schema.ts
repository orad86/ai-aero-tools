import { z } from "zod";

import { icaoSchema } from "../shared/schema";

export const findAirwayExitFixesInput = z
  .object({
    departureIcao: icaoSchema.describe("Departure airport ICAO code, e.g. LCLK"),
    destinationIcao: icaoSchema
      .optional()
      .describe("Destination airport ICAO code: prefer fixes on its side, e.g. LGAV"),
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
    path: ["destinationIcao"],
  });

export type FindAirwayExitFixesInput = z.output<typeof findAirwayExitFixesInput>;
