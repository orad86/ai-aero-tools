import { z } from "zod";

export const getSunriseSunsetInput = z.object({
  latitude: z.number().min(-90).max(90).describe("Latitude, decimal degrees (north positive)"),
  longitude: z.number().min(-180).max(180).describe("Longitude, decimal degrees (east positive)"),
  date: z.iso
    .date()
    .optional()
    .describe(
      "The day at that place, YYYY-MM-DD (default: today, UTC). Times are UTC, so near the date line some fall on the previous or next UTC day",
    ),
});

export type GetSunriseSunsetInput = z.output<typeof getSunriseSunsetInput>;
