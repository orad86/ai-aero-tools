import { z } from "zod";

export const checkPrecipitationInput = z.object({
  latitude: z
    .number()
    .min(-85)
    .max(85)
    .describe("Centre latitude, decimal degrees (-85 to 85: the radar map's Web Mercator limit)"),
  longitude: z
    .number()
    .min(-180)
    .max(180)
    .describe("Centre longitude, decimal degrees (-180 to 180)"),
  radiusNm: z
    .number()
    .min(1)
    .max(100)
    .default(25)
    .describe("Radius to scan, nautical miles (1-100, default 25)"),
});

export type CheckPrecipitationInput = z.output<typeof checkPrecipitationInput>;
