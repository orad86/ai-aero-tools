import { z } from "zod";

import { latitudeSchema, longitudeSchema } from "../shared/schema";

export const calculateMinimumSafeAltitudeInput = z.object({
  latitude: latitudeSchema.describe("Centre, decimal degrees, e.g. 32.81"),
  longitude: longitudeSchema.describe("Centre, decimal degrees, e.g. 35.04"),
  radiusNm: z
    .number()
    .min(1)
    .max(50)
    .default(25)
    .describe(
      "Radius around the centre, nautical miles (1-50, default 25 as for a PANS-OPS MSA sector)",
    ),
  clearanceFt: z
    .union([z.literal(1000), z.literal(2000)])
    .default(1000)
    .describe(
      "Clearance above the highest terrain, feet: 1000 (ICAO PANS-OPS, 14 CFR 91.177) or 2000 (mountainous areas, 14 CFR 95). Default 1000",
    ),
});

export type CalculateMinimumSafeAltitudeInput = z.output<typeof calculateMinimumSafeAltitudeInput>;
