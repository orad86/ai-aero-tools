// Reference formulas for the answer key, written from their definitions and importing nothing from src/:
// a mistake in a tool must show up as a disagreement, not be copied into the expected answer.

import type { Position } from "./types";

const RAD = Math.PI / 180;
const FEET_PER_NM = 6076.12;
const ISA_SEA_LEVEL_K = 288.15;
const LAPSE_K_PER_FT = 0.0019812;
const PRESSURE_EXPONENT = 5.25588;
const SOUND_SPEED_ISA_KT = 661.479;

/** Pressure ratio of the 1976 standard atmosphere below 36,089 ft. */
export function pressureRatio(pressureAltitudeFt: number): number {
  return (1 - (LAPSE_K_PER_FT * pressureAltitudeFt) / ISA_SEA_LEVEL_K) ** PRESSURE_EXPONENT;
}

/** Exact density altitude in dry air: the ISA altitude with the same density. */
export function densityAltitudeFt(pressureAltitudeFt: number, oatC: number): number {
  const densityRatio = pressureRatio(pressureAltitudeFt) / ((oatC + 273.15) / ISA_SEA_LEVEL_K);
  return (1 - densityRatio ** (1 / (PRESSURE_EXPONENT - 1))) * (ISA_SEA_LEVEL_K / LAPSE_K_PER_FT);
}

export function machFromCas(casKt: number, pressureAltitudeFt: number): number {
  const impactOverSeaLevel = (1 + 0.2 * (casKt / SOUND_SPEED_ISA_KT) ** 2) ** 3.5 - 1;
  const impactOverStatic = impactOverSeaLevel / pressureRatio(pressureAltitudeFt);
  return Math.sqrt(5 * ((impactOverStatic + 1) ** (1 / 3.5) - 1));
}

export function speedOfSoundKt(oatC: number): number {
  return SOUND_SPEED_ISA_KT * Math.sqrt((oatC + 273.15) / ISA_SEA_LEVEL_K);
}

export function trueAirspeedKt(casKt: number, pressureAltitudeFt: number, oatC: number): number {
  return machFromCas(casKt, pressureAltitudeFt) * speedOfSoundKt(oatC);
}

/** Pressure altitude of a field: the altitude difference between the QNH and 1013.25 hPa datums. */
export function pressureAltitudeFt(elevationFt: number, qnhHpa: number): number {
  const datumFt =
    (1 - (qnhHpa / 1013.25) ** (1 / PRESSURE_EXPONENT)) * (ISA_SEA_LEVEL_K / LAPSE_K_PER_FT);
  return elevationFt + datumFt;
}

export interface WindTriangle {
  courseDeg: number;
  tasKt: number;
  windFromDeg: number;
  windKt: number;
}

export function windTriangle(input: WindTriangle): { headingDeg: number; groundSpeedKt: number } {
  const angle = (input.windFromDeg - input.courseDeg) * RAD;
  const correction = Math.asin((input.windKt * Math.sin(angle)) / input.tasKt);
  return {
    headingDeg: (input.courseDeg + correction / RAD + 360) % 360,
    groundSpeedKt: input.tasKt * Math.cos(correction) - input.windKt * Math.cos(angle),
  };
}

export function crosswindKt(runwayDeg: number, windFromDeg: number, windKt: number): number {
  return Math.abs(windKt * Math.sin((windFromDeg - runwayDeg) * RAD));
}

/** Great-circle distance (haversine, mean earth radius 3440.065 NM). */
export function distanceNm(from: Position, to: Position): number {
  const halfLat = ((to[0] - from[0]) * RAD) / 2;
  const halfLon = ((to[1] - from[1]) * RAD) / 2;
  const h =
    Math.sin(halfLat) ** 2 +
    Math.cos(from[0] * RAD) * Math.cos(to[0] * RAD) * Math.sin(halfLon) ** 2;
  return 2 * 3440.065 * Math.asin(Math.sqrt(h));
}

/** Length of a route flown direct from point to point. */
export function pathNm(points: readonly Position[]): number {
  return points
    .slice(1)
    .reduce((total, point, i) => total + distanceNm(points[i] as Position, point), 0);
}

/** Initial great-circle course, degrees true. */
export function initialCourseDeg(from: Position, to: Position): number {
  const deltaLon = (to[1] - from[1]) * RAD;
  const y = Math.sin(deltaLon) * Math.cos(to[0] * RAD);
  const x =
    Math.cos(from[0] * RAD) * Math.sin(to[0] * RAD) -
    Math.sin(from[0] * RAD) * Math.cos(to[0] * RAD) * Math.cos(deltaLon);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

/** The point a fraction of the way along the great circle. */
export function alongTrack(from: Position, to: Position, fraction: number): Position {
  const angle = distanceNm(from, to) / 3440.065;
  const [a, b] = [Math.sin((1 - fraction) * angle), Math.sin(fraction * angle)].map(
    (part) => part / Math.sin(angle),
  ) as [number, number];
  const [lat1, lon1, lat2, lon2] = [from[0], from[1], to[0], to[1]].map((d) => d * RAD) as [
    number,
    number,
    number,
    number,
  ];
  const x = a * Math.cos(lat1) * Math.cos(lon1) + b * Math.cos(lat2) * Math.cos(lon2);
  const y = a * Math.cos(lat1) * Math.sin(lon1) + b * Math.cos(lat2) * Math.sin(lon2);
  const z = a * Math.sin(lat1) + b * Math.sin(lat2);
  return [Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD];
}

/** Point of equal time, distance from departure: D x H / (O + H). */
export function equalTimeNm(totalNm: number, onwardKt: number, homeKt: number): number {
  return (totalNm * homeKt) / (onwardKt + homeKt);
}

export interface ReturnFuel {
  usableLbs: number;
  outKt: number;
  homeKt: number;
  outPph: number;
  homePph: number;
}

/** Point of no return, distance from departure: usable fuel over fuel per NM out plus per NM home. */
export function noReturnNm(input: ReturnFuel): number {
  return input.usableLbs / (input.outPph / input.outKt + input.homePph / input.homeKt);
}

export function glideNm(heightFt: number, glideRatio: number): number {
  return (heightFt * glideRatio) / FEET_PER_NM;
}

/**
 * Sunrise or sunset in minutes after 00:00 UTC, by the sunrise equation (mean anomaly, equation of
 * the centre, declination). A different method from the NOAA one in get_sunrise_sunset.
 */
export function sunEventUtcMin(
  event: "sunrise" | "sunset",
  date: string,
  [latitude, longitude]: Position,
): number {
  const day = Math.round(Date.parse(`${date}T12:00:00Z`) / 86_400_000 - 10_957.5) + 0.0008;
  const solarNoon = day - longitude / 360;
  const anomaly = (357.5291 + 0.98560028 * solarNoon) % 360;
  const centre =
    1.9148 * Math.sin(anomaly * RAD) +
    0.02 * Math.sin(2 * anomaly * RAD) +
    0.0003 * Math.sin(3 * anomaly * RAD);
  const eclipticLongitude = (anomaly + centre + 180 + 102.9372) % 360;
  const transit =
    solarNoon + 0.0053 * Math.sin(anomaly * RAD) - 0.0069 * Math.sin(2 * eclipticLongitude * RAD);
  const sinDeclination = Math.sin(eclipticLongitude * RAD) * Math.sin(23.4397 * RAD);
  const cosHourAngle =
    (Math.sin(-0.833 * RAD) - Math.sin(latitude * RAD) * sinDeclination) /
    (Math.cos(latitude * RAD) * Math.cos(Math.asin(sinDeclination)));
  const hourAngle = Math.acos(cosHourAngle) / RAD / 360;
  const eventDay = event === "sunrise" ? transit - hourAngle : transit + hourAngle;
  // Day numbers count from noon UTC on 2000-01-01.
  return ((((eventDay + 0.5) % 1) + 1) % 1) * 1440;
}
