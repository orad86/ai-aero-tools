// When a forecast has changed enough to matter: the criteria for changing or amending a TAF, ICAO
// Annex 3 (20th edition), Appendix 5, 1.3.1 and 1.3.2, with the values it adds for VFR flights
// (visibility 5000 m, cloud 1500 ft).

import type { Visibility, Wind } from "../../../utils/weather/aviation-weather";

const VISIBILITY_LIMITS_M = [150, 350, 600, 800, 1500, 3000, 5000];
const CEILING_LIMITS_FT = [100, 200, 500, 1000, 1500];

const METRES_PER_SM = 1609.344;
/** The source converts metres to miles with two decimals; back in metres, 50 m steps undo that. */
const VISIBILITY_STEP_M = 50;

const MIN_DIRECTION_CHANGE_DEG = 60;
const MIN_SPEED_FOR_DIRECTION_KT = 10;
const MIN_SPEED_CHANGE_KT = 10;
const MIN_SPEED_FOR_GUST_KT = 15;

/** Metres; Infinity for "or more", null when not given. */
export function visibilityM({ visibilitySm, isOrMore }: Visibility): number | null {
  if (visibilitySm === null) return null;
  if (isOrMore) return Infinity;
  return Math.round((visibilitySm * METRES_PER_SM) / VISIBILITY_STEP_M) * VISIBILITY_STEP_M;
}

/** True when a value reaches or drops below one of the limits between the two. */
const crossesLimit = (before: number, after: number, limits: readonly number[]): boolean =>
  limits.some((limit) => before >= limit !== after >= limit);

export function isVisibilityChange(before: Visibility, after: Visibility): boolean {
  const from = visibilityM(before);
  const to = visibilityM(after);
  return from !== null && to !== null && crossesLimit(from, to, VISIBILITY_LIMITS_M);
}

/** Null is no ceiling, so cloud below 1500 ft growing from FEW or SCT to BKN or OVC counts too. */
export const isCeilingChange = (before: number | null, after: number | null): boolean =>
  crossesLimit(before ?? Infinity, after ?? Infinity, CEILING_LIMITS_FT);

function directionChangeDeg(before: Wind, after: Wind): number {
  if (before.directionDeg === null || after.directionDeg === null) return 0;
  const difference = Math.abs(before.directionDeg - after.directionDeg) % 360;
  return Math.min(difference, 360 - difference);
}

export function isWindChange(before: Wind, after: Wind): boolean {
  if (before.speedKt === null || after.speedKt === null) return false;
  const strongerKt = Math.max(before.speedKt, after.speedKt);
  const gustExcess = ({ speedKt, gustKt }: Wind) => (gustKt ?? speedKt ?? 0) - (speedKt ?? 0);
  return (
    Math.abs(before.speedKt - after.speedKt) >= MIN_SPEED_CHANGE_KT ||
    (strongerKt >= MIN_SPEED_FOR_DIRECTION_KT &&
      directionChangeDeg(before, after) >= MIN_DIRECTION_CHANGE_DEG) ||
    (strongerKt >= MIN_SPEED_FOR_GUST_KT &&
      Math.abs(gustExcess(before) - gustExcess(after)) >= MIN_SPEED_CHANGE_KT)
  );
}

/** Weather whose start, end or intensity counts whatever its intensity is. */
const ALWAYS_SIGNIFICANT = /^(FZFG|FZ(DZ|RA|UP)+|(DR|BL)(DU|SA|SN)|SQ|FC|DS|SS)$/;
const PRECIPITATION = /(?:DZ|RA|SN|SG|PL|GR|GS|UP)+$/;

/** Rain, snow... with its intensity when moderate or heavy; light or nearby precipitation does not count. */
function significantPrecipitation(intensity: string, body: string): string[] {
  const precipitation = PRECIPITATION.exec(body)?.[0];
  const isModerateOrHeavy = intensity === "" || intensity === "+";
  return precipitation && isModerateOrHeavy ? [`${intensity}${precipitation}`] : [];
}

/** The parts of one weather code the criteria cover, e.g. "+TSRA" is a thunderstorm and heavy rain. */
function significantParts(code: string): string[] {
  const intensity = /^(\+|-|VC)/.exec(code)?.[0] ?? "";
  const body = code.slice(intensity.length);
  if (ALWAYS_SIGNIFICANT.test(body)) return [code];
  const thunderstorm = body.startsWith("TS") ? [intensity === "VC" ? "VCTS" : "TS"] : [];
  return [...thunderstorm, ...significantPrecipitation(intensity, body)];
}

const significantWeather = (codes: readonly string[]): string =>
  [...new Set(codes.flatMap(significantParts))].sort().join(" ");

export const isWeatherChange = (before: readonly string[], after: readonly string[]): boolean =>
  significantWeather(before) !== significantWeather(after);
