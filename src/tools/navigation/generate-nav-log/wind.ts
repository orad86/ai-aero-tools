// Winds for the nav log: the wind at an altitude from forecast levels, and the wind triangle.

import { distanceNm, type GeoPoint } from "../../../utils/geodesy";
import type { WindLevel } from "./schema";

export interface WindAt {
  directionDeg: number;
  speedKt: number;
  temperatureC: number | null;
  /** True when the altitude is above or below every given level and the nearest one was used. */
  isClamped: boolean;
}

const RAD = Math.PI / 180;

function bracket(
  levels: readonly WindLevel[],
  altitudeFt: number,
): { lower?: WindLevel; upper?: WindLevel } {
  let lower: WindLevel | undefined;
  let upper: WindLevel | undefined;
  for (const level of levels) {
    if (level.altitudeFt <= altitudeFt && (!lower || level.altitudeFt > lower.altitudeFt)) {
      lower = level;
    }
    if (level.altitudeFt >= altitudeFt && (!upper || level.altitudeFt < upper.altitudeFt)) {
      upper = level;
    }
  }
  return { lower, upper };
}

/** Linear interpolation of two levels as wind vectors, so 350° and 010° average to 360°, not 180°. */
function blend(lower: WindLevel, upper: WindLevel, fraction: number): Omit<WindAt, "isClamped"> {
  const component = (level: WindLevel, trig: (angle: number) => number) =>
    level.speedKt * trig(level.directionDeg * RAD);
  const east = component(lower, Math.sin) * (1 - fraction) + component(upper, Math.sin) * fraction;
  const north = component(lower, Math.cos) * (1 - fraction) + component(upper, Math.cos) * fraction;
  const speedKt = Math.hypot(east, north);
  const direction = (Math.atan2(east, north) / RAD + 360) % 360;
  const temperatureC =
    lower.temperatureC !== undefined && upper.temperatureC !== undefined
      ? lower.temperatureC + (upper.temperatureC - lower.temperatureC) * fraction
      : null;
  return { directionDeg: speedKt < 0.5 ? 0 : direction, speedKt, temperatureC };
}

const positionOf = (level: WindLevel): GeoPoint | null =>
  level.latitude === undefined || level.longitude === undefined
    ? null
    : { latitude: level.latitude, longitude: level.longitude };

/**
 * The levels that apply at `point`: when levels carry positions, those of the forecast position
 * nearest it (plus any level without a position); otherwise all of them.
 */
export function levelsNear(levels: readonly WindLevel[], point: GeoPoint): readonly WindLevel[] {
  let nearest: GeoPoint | null = null;
  for (const level of levels) {
    const position = positionOf(level);
    if (position && (!nearest || distanceNm(point, position) < distanceNm(point, nearest)))
      nearest = position;
  }
  if (!nearest) return levels;
  const at = nearest;
  return levels.filter((level) => {
    const position = positionOf(level);
    return !position || (position.latitude === at.latitude && position.longitude === at.longitude);
  });
}

/**
 * Wind at `altitudeFt`, interpolated between the nearest given levels below and above it. Beyond the
 * given levels the nearest level is used (isClamped). Temperature only where both levels give one.
 */
export function windAt(levels: readonly WindLevel[], altitudeFt: number): WindAt | null {
  const { lower, upper } = bracket(levels, altitudeFt);
  const only = lower ?? upper;
  if (!only) return null;
  if (!lower || !upper) return { ...blend(only, only, 0), isClamped: true };
  const span = upper.altitudeFt - lower.altitudeFt;
  const fraction = span === 0 ? 0 : (altitudeFt - lower.altitudeFt) / span;
  return { ...blend(lower, upper, fraction), isClamped: false };
}

export interface WindTriangle {
  trueHeadingDeg: number;
  groundSpeedKt: number;
  /** Along-track wind, knots: positive tailwind, negative headwind (P / M on an OFP). */
  windComponentKt: number;
}

/**
 * Heading and ground speed holding `trackDeg` (FAA-H-8083-25C, ch. 16):
 * WCA = asin(XW / TAS), GS = TAS·cos(WCA) − HW, with HW and XW the head and cross components.
 * Throws when no heading holds the track or the ground speed would not be positive.
 */
export function windTriangle(
  trackDeg: number,
  tasKt: number,
  wind: { directionDeg: number; speedKt: number },
): WindTriangle {
  const angle = (wind.directionDeg - trackDeg) * RAD;
  const headwind = wind.speedKt * Math.cos(angle);
  const crosswind = wind.speedKt * Math.sin(angle);
  if (Math.abs(crosswind) >= tasKt) {
    throw new Error(
      `No heading holds track ${String(Math.round(trackDeg))}°: the ${String(Math.round(Math.abs(crosswind)))} kt crosswind is not less than TAS ${String(tasKt)} kt.`,
    );
  }
  const correction = Math.asin(crosswind / tasKt);
  const groundSpeedKt = tasKt * Math.cos(correction) - headwind;
  if (groundSpeedKt <= 0) {
    throw new Error(
      `The ${String(Math.round(headwind))} kt headwind on track ${String(Math.round(trackDeg))}° stops all progress at TAS ${String(tasKt)} kt.`,
    );
  }
  return {
    trueHeadingDeg: (trackDeg + correction / RAD + 360) % 360,
    groundSpeedKt,
    windComponentKt: -headwind,
  };
}
