// Expected answers that change with time, read straight from aviationweather.gov and not through a tool.

import type { Expected } from "./types";

const BASE = "https://aviationweather.gov/api/data";
const FEET_PER_METRE = 3.28084;

async function fetchFirst(path: string): Promise<Record<string, unknown>> {
  const response = await fetch(`${BASE}/${path}`, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`aviationweather.gov answered HTTP ${String(response.status)}`);
  const rows = (await response.json()) as Record<string, unknown>[];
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
