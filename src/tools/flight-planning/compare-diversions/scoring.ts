// Each part of the score as a fraction from 0 to 1; the urgency sets the weights.

import type { DiversionCandidate, Urgency } from "./schema";

type Part = "distance" | "weather" | "runway" | "fuel" | "facilities";
export type ScoreBreakdown = Record<Part, number>;

/** Points per part; each row sums to 100. */
export const WEIGHTS: Record<Urgency, ScoreBreakdown> = {
  normal: { distance: 25, weather: 25, runway: 20, fuel: 15, facilities: 15 },
  urgent: { distance: 35, weather: 25, runway: 15, fuel: 15, facilities: 10 },
  emergency: { distance: 45, weather: 20, runway: 15, fuel: 15, facilities: 5 },
};

/**
 * Rough approach minimums for the suitability test: ILS CAT I 200 ft / ½ SM, otherwise a
 * typical non-precision 500 ft / 1 SM (FAA-H-8083-16, Instrument Procedures Handbook). Check the charts.
 */
export function minimumsFor(airport: DiversionCandidate) {
  return airport.hasIls
    ? { ceilingFt: 200, visibilitySm: 0.5 }
    : { ceilingFt: 500, visibilitySm: 1 };
}

const step = (value: number, steps: readonly (readonly [number, number])[]) =>
  steps.find(([limit]) => value >= limit)?.[1] ?? 0;

const CEILING_STEPS = [
  [3000, 1],
  [1000, 0.8],
  [500, 0.5],
  [200, 0.2],
] as const;
const VISIBILITY_STEPS = [
  [5, 1],
  [3, 0.8],
  [1, 0.5],
  [0.5, 0.2],
] as const;
const CATEGORY_SCORE = { VFR: 1, MVFR: 0.7, IFR: 0.4, LIFR: 0.1 } as const;
const TREND_ADJUSTMENT = { improving: 0.1, stable: 0, deteriorating: -0.2 } as const;
/** Score for an airport with no weather given. */
const UNKNOWN_WEATHER = 0.6;

export function weatherScore(weather: DiversionCandidate["weather"]): number {
  if (!weather) return UNKNOWN_WEATHER;
  const { ceilingFt, visibilitySm, flightCategory, trend } = weather;
  const parts = [
    ...(ceilingFt === undefined ? [] : [step(ceilingFt, CEILING_STEPS)]),
    ...(visibilitySm === undefined ? [] : [step(visibilitySm, VISIBILITY_STEPS)]),
  ];
  let base = UNKNOWN_WEATHER;
  if (parts.length > 0) base = Math.min(...parts);
  else if (flightCategory) base = CATEGORY_SCORE[flightCategory];
  return Math.min(1, Math.max(0, base + (trend ? TREND_ADJUSTMENT[trend] : 0)));
}

/** Fuel on arrival beyond the reserve, in minutes of flight. */
export function fuelScore(spareMin: number): number {
  return step(spareMin, [
    [45, 1],
    [30, 0.8],
    [15, 0.5],
    [0, 0.25],
  ]);
}

/** Half marks for a usable runway, full marks with 5000 ft to spare. */
export function runwayScore(longestFt: number, requiredFt: number): number {
  return longestFt < requiredFt ? 0 : Math.min(1, 0.5 + (longestFt - requiredFt) / 10_000);
}

export function facilitiesScore(airport: DiversionCandidate): number {
  const points =
    (airport.hasAtc ? 5 : 0) +
    (airport.hasIls ? 5 : 0) +
    (airport.hasFuel ? 3 : 0) +
    (airport.hasMaintenance ? 2 : 0);
  return points / 15;
}
