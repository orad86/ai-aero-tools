import { legPairs } from "../shared/route";
import type { DetectIcingRiskInput } from "./schema";

/** Standard lapse rate, °C per foot (ICAO Doc 7488, 1.98 °C per 1000 ft). */
const LAPSE_C_PER_FT = 0.00198;

/**
 * Temperature at an altitude: interpolated from the profile when the altitude lies within it,
 * otherwise the standard lapse rate from the freezing level (0 °C there).
 */
export function temperatureAt(input: DetectIcingRiskInput, altitudeFt: number): number {
  const profile = [...input.temperatureProfile].sort(
    (first, second) => first.altitudeFt - second.altitudeFt,
  );
  for (const [below, above] of legPairs(profile)) {
    if (altitudeFt < below.altitudeFt || altitudeFt > above.altitudeFt) continue;
    const span = above.altitudeFt - below.altitudeFt;
    const fraction = span === 0 ? 0 : (altitudeFt - below.altitudeFt) / span;
    return below.temperatureC + (above.temperatureC - below.temperatureC) * fraction;
  }
  return -(altitudeFt - input.freezingLevelFt) * LAPSE_C_PER_FT;
}

/** Lowest profile altitude colder than the limit, if any. */
export function firstAltitudeColderThan(
  input: DetectIcingRiskInput,
  limitC: number,
): number | undefined {
  return [...input.temperatureProfile]
    .sort((first, second) => first.altitudeFt - second.altitudeFt)
    .find((point) => point.temperatureC < limitC)?.altitudeFt;
}
