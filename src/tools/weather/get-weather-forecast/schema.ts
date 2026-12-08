import { z } from "zod";

import { latitude, longitude } from "../../flight-planning/shared/schemas";

export const forecastLocation = z
  .object({
    icao: z
      .string()
      .regex(/^[A-Za-z0-9]{4}$/)
      .transform((value) => value.toUpperCase())
      .optional()
      .describe("Airport ICAO code, e.g. LLBG (instead of latitude/longitude)"),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    name: z.string().min(1).max(40).optional().describe("Label for a latitude/longitude location"),
  })
  .refine(
    (location) =>
      (location.icao !== undefined) !==
      (location.latitude !== undefined && location.longitude !== undefined),
    { error: "give either icao, or both latitude and longitude" },
  );

const utcTime = (description: string) =>
  z.iso.datetime({ offset: true }).optional().describe(description);

export const getWeatherForecastInput = z.object({
  locations: z
    .array(forecastLocation)
    .min(1)
    .max(10)
    .describe("Places to forecast (1-10): airports by icao, or points by latitude/longitude"),
  startUtc: utcTime("Start of the forecast window, ISO-8601 UTC; default now"),
  endUtc: utcTime(
    "End of the window, ISO-8601 UTC; default startUtc + 6 h; at most 48 h after startUtc",
  ),
});

export type GetWeatherForecastInput = z.output<typeof getWeatherForecastInput>;
export type ForecastLocation = z.output<typeof forecastLocation>;
