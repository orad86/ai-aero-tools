// Forecast error of a group of hours, and the grouping by season and time of day.

import { round } from "../../../utils/geodesy";
import type { WindPair } from "./pairs";

const HOURS_PER_BLOCK = 6;
/** Three-month seasons named by their months, so they read the same in both hemispheres. */
const SEASONS = ["dec_feb", "mar_may", "jun_aug", "sep_nov"] as const;

export type Season = (typeof SEASONS)[number];

export interface AccuracyLimits {
  minSampleCount: number;
  minDirectionWindKt: number;
}

export interface WindAccuracy {
  /** Hours compared. */
  sampleCount: number;
  hasFewSamples: boolean;
  meanForecastSpeedKt: number;
  meanObservedSpeedKt: number;
  /** Mean of forecast minus observed: negative means the forecast was too low. */
  speedBiasKt: number;
  /** Mean size of the speed error, whichever way. */
  speedMeanAbsoluteErrorKt: number;
  /** Hours whose direction was compared. */
  directionSampleCount: number;
  hasFewDirectionSamples: boolean;
  /** Mean of forecast minus observed: positive means the forecast was clockwise (veered) of the wind; null without samples. */
  directionBiasDeg: number | null;
  directionMeanAbsoluteErrorDeg: number | null;
}

export interface AccuracyBlock extends WindAccuracy {
  season: Season;
  /** Six hours UTC, the end not included, e.g. "12-18". */
  hoursUtc: string;
}

/** The mean, rounded; "+ 0" turns a -0 into 0. */
const roundedMean = (values: readonly number[], decimals: number) =>
  round(values.reduce((sum, value) => sum + value, 0) / values.length, decimals) + 0;

/** Forecast minus observed direction, -180 (excluded) to 180 degrees; null when it can't be compared. */
function directionErrorDeg(pair: WindPair, minWindKt: number): number | null {
  const { forecastDirectionDeg, observedDirectionDeg } = pair;
  if (forecastDirectionDeg === null || observedDirectionDeg === null) return null;
  if (Math.min(pair.forecastSpeedKt, pair.observedSpeedKt) < minWindKt) return null;
  const clockwise = (forecastDirectionDeg - observedDirectionDeg + 720) % 360;
  return clockwise > 180 ? clockwise - 360 : clockwise;
}

/** Accuracy over `pairs`, of which there must be at least one. */
export function windAccuracy(pairs: readonly WindPair[], limits: AccuracyLimits): WindAccuracy {
  const speedErrors = pairs.map((pair) => pair.forecastSpeedKt - pair.observedSpeedKt);
  const directionErrors = pairs
    .map((pair) => directionErrorDeg(pair, limits.minDirectionWindKt))
    .filter((error) => error !== null);
  const hasDirections = directionErrors.length > 0;
  return {
    sampleCount: pairs.length,
    hasFewSamples: pairs.length < limits.minSampleCount,
    meanForecastSpeedKt: roundedMean(
      pairs.map((pair) => pair.forecastSpeedKt),
      1,
    ),
    meanObservedSpeedKt: roundedMean(
      pairs.map((pair) => pair.observedSpeedKt),
      1,
    ),
    speedBiasKt: roundedMean(speedErrors, 1),
    speedMeanAbsoluteErrorKt: roundedMean(speedErrors.map(Math.abs), 1),
    directionSampleCount: directionErrors.length,
    hasFewDirectionSamples: directionErrors.length < limits.minSampleCount,
    directionBiasDeg: hasDirections ? roundedMean(directionErrors, 0) : null,
    directionMeanAbsoluteErrorDeg: hasDirections
      ? roundedMean(directionErrors.map(Math.abs), 0)
      : null,
  };
}

const twoDigits = (hour: number) => String(hour).padStart(2, "0");

/** Accuracy for each season and 6-hour UTC block that has any hours, in calendar order. */
export function accuracyBlocks(
  pairs: readonly WindPair[],
  limits: AccuracyLimits,
): AccuracyBlock[] {
  const groups = new Map<number, WindPair[]>();
  for (const pair of pairs) {
    const time = new Date(pair.timeMs);
    const season = Math.floor(((time.getUTCMonth() + 1) % 12) / 3);
    const key = season * 24 + Math.floor(time.getUTCHours() / HOURS_PER_BLOCK) * HOURS_PER_BLOCK;
    const group = groups.get(key);
    if (group) group.push(pair);
    else groups.set(key, [pair]);
  }
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([key, group]) => {
      const startHour = key % 24;
      return {
        season: SEASONS[Math.floor(key / 24)] ?? "dec_feb",
        hoursUtc: `${twoDigits(startHour)}-${twoDigits(startHour + HOURS_PER_BLOCK)}`,
        ...windAccuracy(group, limits),
      };
    });
}
