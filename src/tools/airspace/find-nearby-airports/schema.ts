import { z } from "zod";

import { icaoSchema, latitudeSchema, longitudeSchema } from "../shared/schema";

export const SIZE_ORDER = ["large_airport", "medium_airport", "small_airport"] as const;

export const findNearbyAirportsInput = z
  .object({
    icao: icaoSchema
      .optional()
      .describe("Search around this airport (it is left out of the results), e.g. LLBG"),
    latitude: latitudeSchema
      .optional()
      .describe("Search around this point instead: decimal degrees"),
    longitude: longitudeSchema.optional().describe("Decimal degrees; goes with latitude"),
    radiusNm: z.number().min(1).max(500).default(50).describe("Search radius, nautical miles"),
    maxResults: z.number().int().min(1).max(50).default(10).describe("Most airports to return"),
    minType: z
      .enum(SIZE_ORDER)
      .optional()
      .describe(
        "Smallest OurAirports size to include: large_airport, medium_airport or small_airport (heliports and seaplane bases are then left out). Default: every type",
      ),
    minRunwayLengthFt: z
      .number()
      .min(1)
      .max(20_000)
      .optional()
      .describe(
        "Only airports whose longest open runway is at least this long, feet (OurAirports lengths, not declared distances), e.g. 8000 for a B747 en-route alternate",
      ),
    requireScheduledService: z
      .boolean()
      .default(false)
      .describe("Only airports with scheduled airline service (OurAirports flag)"),
  })
  .refine((input) => (input.latitude === undefined) === (input.longitude === undefined), {
    error: "Give latitude and longitude together",
    path: ["longitude"],
  })
  .refine((input) => (input.icao === undefined) !== (input.latitude === undefined), {
    error: "Give either icao or latitude + longitude",
    path: ["icao"],
  });

export type FindNearbyAirportsInput = z.output<typeof findNearbyAirportsInput>;
