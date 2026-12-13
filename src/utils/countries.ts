// Countries from bundled Natural Earth 1:50m admin-0 polygons (src/data/countries.ts, public domain).
// De facto boundaries, land only, about 1 km accuracy: for planning, not for navigation. These are
// not FIRs: a country's airspace also covers its territorial sea, and a FIR can reach far offshore.

import type { CountryPolygon } from "../data/countries";
import { distanceNm, intermediatePoint, normalizeLongitude, type GeoPoint } from "./geodesy";

interface CountryData {
  names: Record<string, string>;
  polygons: CountryPolygon[];
}

let data: CountryData | null = null;

/** Load the country polygons once (about 1.3 MB, so only when first needed). */
export async function loadCountries(): Promise<void> {
  if (data) return;
  const module = await import("../data/countries");
  data = { names: module.COUNTRY_NAMES, polygons: module.COUNTRY_POLYGONS };
}

function requireData(): CountryData {
  if (!data) throw new Error("Countries not loaded: call loadCountries() first");
  return data;
}

/** Country name for an ISO 3166-1 alpha-2 code, or null when the bundled data has no such code. */
export function countryName(code: string): string | null {
  return requireData().names[code] ?? null;
}

/** Every polygon of the given countries. */
export function countryPolygons(codes: ReadonlySet<string>): CountryPolygon[] {
  return requireData().polygons.filter((polygon) => codes.has(polygon.code));
}

/** Ray casting on a flat [lon, lat, ...] ring. */
export function isInsideRing(lon: number, lat: number, ring: readonly number[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i] ?? 0;
    const yi = ring[i + 1] ?? 0;
    const xj = ring[j] ?? 0;
    const yj = ring[j + 1] ?? 0;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function contains(polygon: CountryPolygon, lon: number, lat: number): boolean {
  const [west, south, east, north] = polygon.bbox;
  if (lon < west || lat < south || lon > east || lat > north) return false;
  const [outline, ...holes] = polygon.rings;
  return (
    outline !== undefined &&
    isInsideRing(lon, lat, outline) &&
    !holes.some((hole) => isInsideRing(lon, lat, hole))
  );
}

/** ISO code of the country whose land holds the point, or null over the sea. */
export function countryAt(point: GeoPoint): string | null {
  const lon = normalizeLongitude(point.longitude);
  const found = requireData().polygons.find((polygon) => contains(polygon, lon, point.latitude));
  return found?.code ?? null;
}

export interface CountryCrossing {
  /** ISO 3166-1 alpha-2 code. */
  code: string;
  name: string;
  /** Distance along the route where its land is first overflown, NM. */
  entryDistanceNm: number;
  entry: GeoPoint;
}

/** Sampling step along the route when looking for crossings. */
const CROSSING_STEP_NM = 5;

/** Points every CROSSING_STEP_NM along a leg, with their distance from the route's start. */
function samples(from: GeoPoint, to: GeoPoint, startNm: number): { at: number; point: GeoPoint }[] {
  const length = distanceNm(from, to);
  const steps = Math.max(1, Math.ceil(length / CROSSING_STEP_NM));
  return Array.from({ length: steps + 1 }, (_, step) => ({
    at: startNm + (length * step) / steps,
    point: intermediatePoint(from, to, step / steps),
  }));
}

/**
 * The countries whose land the route overflies, in order, each with where it is first entered.
 * Overflying the sea between two coasts of one country counts once.
 */
export function countriesCrossed(
  legs: readonly { from: GeoPoint; to: GeoPoint }[],
): CountryCrossing[] {
  const crossings: CountryCrossing[] = [];
  let last: string | null = null;
  let flown = 0;
  for (const leg of legs) {
    for (const { at, point } of samples(leg.from, leg.to, flown)) {
      const code = countryAt(point);
      if (code === null || code === last) continue;
      last = code;
      const entry = { latitude: point.latitude, longitude: point.longitude };
      crossings.push({
        code,
        name: countryName(code) ?? code,
        entryDistanceNm: Math.round(at),
        entry,
      });
    }
    flown += distanceNm(leg.from, leg.to);
  }
  return crossings;
}
