import { z } from "zod";

import { icaoSchema, trafficRadiusSchema } from "../shared/schema";

export const getAirportTrafficInput = z.object({
  icao: icaoSchema.describe("Airport ICAO code, e.g. LLBG"),
  radiusNm: trafficRadiusSchema.default(20).describe("Radius around the airport, nautical miles"),
  maxResults: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50)
    .describe("Most aircraft to list, nearest first (the counts include all)"),
});

export type GetAirportTrafficInput = z.output<typeof getAirportTrafficInput>;
