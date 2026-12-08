import { z } from "zod";

import {
  feet,
  identifier,
  latitude,
  longitude,
  pounds,
  poundsPerHour,
  positiveKnots,
} from "../shared/schemas";

export const URGENCIES = ["normal", "urgent", "emergency"] as const;
export type Urgency = (typeof URGENCIES)[number];

export const diversionCandidate = z.object({
  icao: identifier.describe("Airport identifier, e.g. LCPH"),
  name: z.string().max(120).optional(),
  latitude,
  longitude,
  longestRunwayFt: feet("Longest runway, feet", 0, 20_000),
  hasIls: z.boolean().default(false).describe("Has an ILS (precision approach)"),
  hasAtc: z.boolean().default(false).describe("Has a control tower"),
  hasFuel: z.boolean().default(false).describe("Sells fuel"),
  hasMaintenance: z.boolean().default(false).describe("Has maintenance"),
  weather: z
    .object({
      ceilingFt: feet("Ceiling, feet above the airport", 0).optional(),
      visibilitySm: z.number().min(0).max(100).optional().describe("Visibility, statute miles"),
      flightCategory: z.enum(["VFR", "MVFR", "IFR", "LIFR"]).optional(),
      trend: z.enum(["improving", "stable", "deteriorating"]).optional(),
    })
    .optional()
    .describe("Current or forecast weather at the airport"),
});

export type DiversionCandidate = z.output<typeof diversionCandidate>;

export const compareDiversionsInput = z.object({
  latitude,
  longitude,
  groundSpeedKt: positiveKnots("Ground speed, knots"),
  fuelRemainingLbs: pounds("Usable fuel remaining, pounds"),
  fuelFlowPph: poundsPerHour("Fuel flow, pounds per hour"),
  reserveFuelLbs: pounds("Fuel to keep on landing, pounds").default(0),
  minRunwayLengthFt: feet("Shortest usable runway, feet", 0, 20_000),
  urgency: z
    .enum(URGENCIES)
    .default("normal")
    .describe("normal, urgent or emergency: the more urgent, the more distance counts"),
  requireIls: z.boolean().default(false).describe("Only an airport with an ILS is suitable"),
  requireAtc: z.boolean().default(false).describe("Only an airport with a tower is suitable"),
  candidates: z.array(diversionCandidate).min(1).max(50).describe("Airports to compare"),
});

export type CompareDiversionsInput = z.output<typeof compareDiversionsInput>;
