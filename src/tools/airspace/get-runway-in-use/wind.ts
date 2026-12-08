// The surface wind for get_runway_in_use: from a caller's raw METAR, or the latest decoded METAR.

import { fetchMetars } from "../../../utils/weather/aviation-weather";

const KT_PER_MPS = 1.943844;

export interface SurfaceWind {
  /** Degrees true; null when variable. */
  directionDeg: number | null;
  speedKt: number;
  gustKt: number | null;
  isVariable: boolean;
  source: "caller METAR" | "aviationweather.gov";
  /** The METAR's observation time, when the source gives it. */
  observedAtUtc: string | null;
}

/** "27015G25KT", "VRB03KT", "00000KT" or "24008MPS" in a raw METAR (ICAO Annex 3 / WMO FM 15). */
export function windFromMetar(metar: string): SurfaceWind | null {
  const match = /\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)\b/.exec(metar);
  if (!match) return null;
  const [, direction = "", speed = "", gust, unit] = match;
  const factor = unit === "MPS" ? KT_PER_MPS : 1;
  return {
    directionDeg: direction === "VRB" ? null : Number(direction) % 360,
    speedKt: Math.round(Number(speed) * factor),
    gustKt: gust === undefined ? null : Math.round(Number(gust) * factor),
    isVariable: direction === "VRB",
    source: "caller METAR",
    observedAtUtc: null,
  };
}

/** The wind in the station's latest METAR (last 2 hours), or null when there is none. */
export async function latestWind(icao: string): Promise<SurfaceWind | null> {
  const newest = (await fetchMetars(icao, 2)).metars[0];
  if (newest?.speedKt === null || newest?.speedKt === undefined) return null;
  return {
    directionDeg: newest.directionDeg,
    speedKt: newest.speedKt,
    gustKt: newest.gustKt,
    isVariable: newest.isVariable,
    source: "aviationweather.gov",
    observedAtUtc: newest.observedAtUtc,
  };
}
