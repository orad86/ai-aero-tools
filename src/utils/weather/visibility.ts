// Forecast visibility in metres, as ICAO minima are given.

import type { Visibility } from "./aviation-weather";

const METRES_PER_SM = 1609.344;
/** The source converts metres to miles with two decimals; back in metres, 50 m steps undo that. */
const VISIBILITY_STEP_M = 50;

/** Metres; Infinity for "or more", null when not given. */
export function visibilityM({ visibilitySm, isOrMore }: Visibility): number | null {
  if (visibilitySm === null) return null;
  if (isOrMore) return Infinity;
  return Math.round((visibilitySm * METRES_PER_SM) / VISIBILITY_STEP_M) * VISIBILITY_STEP_M;
}
