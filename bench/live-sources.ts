// Expected answers that change with time, read straight from the source and not through a tool.

import * as ref from "./reference";
import type { Expected, Position } from "./types";

const BASE = "https://aviationweather.gov/api/data";
const FEET_PER_METRE = 3.28084;

const TRIES = 8;

/** Reads JSON, trying several times: a dropped connection would otherwise waste a paid answer. */
export async function fetchJson(url: string, retryDelayMs = 1000): Promise<unknown> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok)
        throw new Error(`${new URL(url).host} answered HTTP ${String(response.status)}`);
      return await response.json();
    } catch (error) {
      if (attempt === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
}

async function fetchFirst(path: string): Promise<Record<string, unknown>> {
  const rows = (await fetchJson(`${BASE}/${path}`)) as Record<string, unknown>[];
  if (!rows[0]) throw new Error(`aviationweather.gov has no data for ${path}`);
  return rows[0];
}

function numberOf(row: Record<string, unknown>, field: string): number {
  const value = row[field];
  if (typeof value !== "number") throw new Error(`No numeric ${field} in the live report`);
  return value;
}

/** A numeric field of the latest METAR. */
export function metarNumber(icao: string, field: string, tolerance: number) {
  return async (): Promise<Expected> => {
    const row = await fetchFirst(`metar?ids=${icao}&format=json`);
    return { kind: "number", value: numberOf(row, field), tolerance };
  };
}

export function metarCategory(icao: string) {
  return async (): Promise<Expected> => {
    const { fltCat } = await fetchFirst(`metar?ids=${icao}&format=json`);
    if (typeof fltCat !== "string") throw new Error(`No flight category for ${icao}`);
    return { kind: "choice", value: fltCat };
  };
}

/** Field elevation; the source gives whole metres, hence the tolerance. */
export function airportElevation(icao: string) {
  return async (): Promise<Expected> => {
    const row = await fetchFirst(`airport?ids=${icao}&format=json`);
    return { kind: "number", value: numberOf(row, "elev") * FEET_PER_METRE, tolerance: 15 };
  };
}

export function longestRunway(icao: string) {
  return async (): Promise<Expected> => {
    const { runways } = await fetchFirst(`airport?ids=${icao}&format=json`);
    const lengths = (runways as { dimension: string }[]).map((r) => parseInt(r.dimension, 10));
    return { kind: "number", value: Math.max(...lengths), tolerance: 50 };
  };
}

export function densityAltitudeNow(icao: string, tolerance: number) {
  return async (): Promise<Expected> => {
    const [airport, metar] = await Promise.all([
      fetchFirst(`airport?ids=${icao}&format=json`),
      fetchFirst(`metar?ids=${icao}&format=json`),
    ]);
    const elevationFt = numberOf(airport, "elev") * FEET_PER_METRE;
    const pressureAltitude = ref.pressureAltitudeFt(elevationFt, numberOf(metar, "altim"));
    const value = ref.densityAltitudeFt(pressureAltitude, numberOf(metar, "temp"));
    return { kind: "number", value, tolerance };
  };
}

/** The caller gives the true heading: the source's `alignment` is magnetic outside the US. */
export function crosswindNow(icao: string, runwayTrueDeg: number, tolerance: number) {
  return async (): Promise<Expected> => {
    const metar = await fetchFirst(`metar?ids=${icao}&format=json`);
    // A variable wind has no numeric direction: the attempt is dropped.
    const wind = numberOf(metar, "wdir");
    const value = ref.crosswindKt(runwayTrueDeg, wind, numberOf(metar, "wspd"));
    return { kind: "number", value, tolerance };
  };
}

export function lowestQnh(icaos: readonly string[]) {
  return async (): Promise<Expected> => {
    const reports = await Promise.all(
      icaos.map(async (icao) => {
        const metar = await fetchFirst(`metar?ids=${icao}&format=json`);
        return { icao, qnh: numberOf(metar, "altim") };
      }),
    );
    const [lowest, next] = reports.sort((a, b) => a.qnh - b.qnh);
    if (!lowest || !next || next.qnh - lowest.qnh < 1) throw new Error("The lowest QNH is a tie");
    return { kind: "choice", value: lowest.icao };
  };
}

/** GFS wind at 250 hPa, which is FL340 in the standard atmosphere, at the nearest full hour. */
async function windAt250hPa([latitude, longitude]: Position): Promise<[number, number]> {
  const hour = new Date(Math.round(Date.now() / 3_600_000) * 3_600_000).toISOString().slice(0, 16);
  const query = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    hourly: "wind_direction_250hPa,wind_speed_250hPa",
    wind_speed_unit: "kn",
    start_hour: hour,
    end_hour: hour,
  });
  const { hourly } = (await fetchJson(`https://api.open-meteo.com/v1/gfs?${query.toString()}`)) as {
    hourly: Record<string, unknown[]>;
  };
  const [direction, speed] = [hourly.wind_direction_250hPa?.[0], hourly.wind_speed_250hPa?.[0]];
  if (typeof direction !== "number" || typeof speed !== "number")
    throw new Error("Open-Meteo has no wind for that hour");
  return [direction, speed];
}

export function windAloftSpeed(position: Position, tolerance: number) {
  return async (): Promise<Expected> => {
    const [, speed] = await windAt250hPa(position);
    return { kind: "number", value: speed, tolerance };
  };
}

export function groundSpeedAloft(
  position: Position,
  courseDeg: number,
  tasKt: number,
  tolerance: number,
) {
  return async (): Promise<Expected> => {
    const [windFromDeg, windKt] = await windAt250hPa(position);
    const { groundSpeedKt } = ref.windTriangle({ courseDeg, tasKt, windFromDeg, windKt });
    return { kind: "number", value: groundSpeedKt, tolerance };
  };
}
