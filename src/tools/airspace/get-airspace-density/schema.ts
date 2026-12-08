import { z } from "zod";

import { latitudeSchema, longitudeSchema, trafficRadiusSchema } from "../shared/schema";

const altitudeSchema = z.number().min(-2000).max(60_000);

export const getAirspaceDensityInput = z
  .object({
    latitude: latitudeSchema.describe("Centre, decimal degrees"),
    longitude: longitudeSchema.describe("Centre, decimal degrees"),
    radiusNm: trafficRadiusSchema.default(50).describe("Radius, nautical miles"),
    minAltitudeFt: altitudeSchema
      .optional()
      .describe("Count only aircraft at or above this pressure altitude, feet"),
    maxAltitudeFt: altitudeSchema
      .optional()
      .describe("Count only aircraft at or below this pressure altitude, feet"),
  })
  .refine(
    (input) =>
      input.minAltitudeFt === undefined ||
      input.maxAltitudeFt === undefined ||
      input.minAltitudeFt <= input.maxAltitudeFt,
    { error: "minAltitudeFt must not be above maxAltitudeFt", path: ["maxAltitudeFt"] },
  );

export type GetAirspaceDensityInput = z.output<typeof getAirspaceDensityInput>;
