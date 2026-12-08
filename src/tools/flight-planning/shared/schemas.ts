// zod building blocks shared by the flight-planning tools (docs/conventions.md vocabulary).

import { z } from "zod";

export const latitude = z
  .number()
  .min(-90)
  .max(90)
  .describe("Latitude, decimal degrees (-90 to 90)");
export const longitude = z
  .number()
  .min(-180)
  .max(180)
  .describe("Longitude, decimal degrees (-180 to 180)");
export const identifier = z
  .string()
  .min(1)
  .max(12)
  .describe("Waypoint or airport identifier, e.g. LLBG");

export const geoPoint = z.object({ latitude, longitude });

export const routePoint = z.object({
  latitude,
  longitude,
  identifier: identifier.optional(),
});

export type RoutePoint = z.infer<typeof routePoint>;

export const routePoints = z
  .array(routePoint)
  .min(2)
  .max(500)
  .describe("Route from departure to destination, in order (at least 2 points)");

export const icao = z
  .string()
  .regex(/^[A-Za-z0-9]{3,4}$/)
  .transform((value) => value.toUpperCase())
  .describe("Airport ICAO code, e.g. LLBG");

export const degrees = (description: string) => z.number().min(0).max(360).describe(description);
export const knots = (description: string, max = 1000) =>
  z.number().min(0).max(max).describe(description);
export const positiveKnots = (description: string, max = 1000) =>
  z.number().positive().max(max).describe(description);
export const feet = (description: string, min = -2000, max = 60_000) =>
  z.number().min(min).max(max).describe(description);
export const pounds = (description: string, max = 1_000_000) =>
  z.number().min(0).max(max).describe(description);
export const poundsPerHour = (description: string, max = 50_000) =>
  z.number().positive().max(max).describe(description);
export const nauticalMiles = (description: string, max = 20_000) =>
  z.number().min(0).max(max).describe(description);
export const flightLevel = (description: string) =>
  z.number().int().min(0).max(600).describe(description);
