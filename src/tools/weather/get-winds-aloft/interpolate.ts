// Vertical interpolation between two pressure levels. A flight level is a pressure altitude, so its
// pressure is the ICAO Standard Atmosphere pressure at that altitude (ICAO Doc 7488); between the
// bracketing model levels, quantities are interpolated linearly in ln(pressure), which is linear in
// height for a constant-temperature layer (hypsometric equation).

import { isaPressureHpa } from "../../../utils/atmosphere";

/** GFS isobaric levels served by Open-Meteo (https://open-meteo.com/en/docs/gfs-api), hPa. */
export const GFS_PRESSURE_LEVELS_HPA = [
  1000, 975, 950, 925, 900, 850, 800, 750, 700, 650, 600, 550, 500, 450, 400, 350, 300, 275, 250,
  225, 200, 175, 150, 125, 100, 70,
] as const;

export interface LevelBracket {
  targetHpa: number;
  /** Higher-pressure (lower) level. */
  lowerHpa: number;
  /** Lower-pressure (upper) level. */
  upperHpa: number;
  /** 0 at lowerHpa, 1 at upperHpa. */
  weight: number;
}

/** The two model levels around the flight level's standard pressure, and the ln(p) weight between them. */
export function bracketFlightLevel(flightLevel: number): LevelBracket {
  const targetHpa = isaPressureHpa(flightLevel * 100);
  const levels = GFS_PRESSURE_LEVELS_HPA;
  const upperIndex = levels.findIndex((level) => level <= targetHpa);
  const index = Math.min(Math.max(upperIndex, 1), levels.length - 1);
  const lowerHpa = levels[index - 1] ?? levels[0];
  const upperHpa = levels[index] ?? levels[levels.length - 1] ?? lowerHpa;
  const weight =
    (Math.log(lowerHpa) - Math.log(targetHpa)) / (Math.log(lowerHpa) - Math.log(upperHpa));
  return { targetHpa, lowerHpa, upperHpa, weight: Math.min(Math.max(weight, 0), 1) };
}

export interface LevelWind {
  directionDeg: number;
  speedKt: number;
  temperatureC: number;
}

/** Wind from `directionDeg` at `speedKt` as east (u) and north (v) components. */
function toComponents(wind: LevelWind) {
  const radians = (wind.directionDeg * Math.PI) / 180;
  return { u: -wind.speedKt * Math.sin(radians), v: -wind.speedKt * Math.cos(radians) };
}

/** Wind direction (from, degrees true, 1-360) and speed from u/v components. */
export function fromComponents(u: number, v: number): { directionDeg: number; speedKt: number } {
  const speedKt = Math.hypot(u, v);
  const direction = ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;
  return { directionDeg: speedKt === 0 ? 0 : Math.round(direction) || 360, speedKt };
}

/** Interpolates wind (as components) and temperature between two levels. */
export function interpolateLevels(lower: LevelWind, upper: LevelWind, weight: number) {
  const below = toComponents(lower);
  const above = toComponents(upper);
  const u = below.u + (above.u - below.u) * weight;
  const v = below.v + (above.v - below.v) * weight;
  return {
    u,
    v,
    ...fromComponents(u, v),
    temperatureC: lower.temperatureC + (upper.temperatureC - lower.temperatureC) * weight,
  };
}
