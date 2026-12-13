// Airspace to keep out of: the land of some countries plus a margin, as a 0.1° grid, so that the
// airway search can test thousands of segments quickly. Built per set of countries and margin, and
// kept for the next call.
//
// The grid is conservative: a cell counts as blocked when any part of it may lie within the margin
// of a border or coast. Segments are tested every SEGMENT_STEP_NM along their great circle.

import type { CountryPolygon } from "../data/countries";
import { countryPolygons } from "./countries";
import { distanceNm, intermediatePoint, normalizeLongitude, type GeoPoint } from "./geodesy";
import { LRUCache } from "./lru-cache";

const CELL_DEG = 0.1;
const COLUMNS = 3600;
const ROWS = 1800;
const NM_PER_DEG = 60;
/** Half the diagonal of a cell at the equator, NM: added to the margin to stay conservative. */
const CELL_HALF_DIAGONAL_NM = (CELL_DEG * NM_PER_DEG * Math.SQRT2) / 2;
/** Spacing of the points tested along a border, and along a segment, NM. */
const BORDER_STEP_NM = 3;
const SEGMENT_STEP_NM = 3;

export interface AvoidMask {
  /** True when the point is within the margin of an avoided country. */
  isBlocked: (point: GeoPoint) => boolean;
  /** True when any part of the great-circle segment is. */
  crosses: (from: GeoPoint, to: GeoPoint) => boolean;
}

const rowOf = (lat: number) => Math.min(ROWS - 1, Math.max(0, Math.floor((lat + 90) / CELL_DEG)));
const columnOf = (lon: number) =>
  ((Math.floor((normalizeLongitude(lon) + 180) / CELL_DEG) % COLUMNS) + COLUMNS) % COLUMNS;
const cellLatitude = (row: number) => -90 + (row + 0.5) * CELL_DEG;
const cellLongitude = (column: number) => -180 + (column + 0.5) * CELL_DEG;

/** Longitudes where a flat ring crosses the latitude. */
function crossingsAt(ring: readonly number[], lat: number, out: number[]): void {
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i] ?? 0;
    const yi = ring[i + 1] ?? 0;
    const xj = ring[j] ?? 0;
    const yj = ring[j + 1] ?? 0;
    if (yi > lat !== yj > lat) out.push(xi + ((lat - yi) * (xj - xi)) / (yj - yi));
  }
}

/** Marks the cells whose centre lies inside the polygon (scanline, even-odd, so holes stay open). */
function fillInterior(grid: Uint8Array, polygon: CountryPolygon): void {
  const [, south, , north] = polygon.bbox;
  for (let row = rowOf(south); row <= rowOf(north); row++) {
    const xs: number[] = [];
    for (const ring of polygon.rings) crossingsAt(ring, cellLatitude(row), xs);
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const first = Math.ceil(((xs[k] ?? 0) + 180) / CELL_DEG - 0.5);
      const last = Math.floor(((xs[k + 1] ?? 0) + 180) / CELL_DEG - 0.5);
      for (let column = Math.max(0, first); column <= Math.min(COLUMNS - 1, last); column++)
        grid[row * COLUMNS + column] = 1;
    }
  }
}

/** Marks every cell within `radiusNm` of the point. */
function markAround(grid: Uint8Array, point: GeoPoint, radiusNm: number): void {
  const reachRows = Math.ceil(radiusNm / (CELL_DEG * NM_PER_DEG));
  const centreRow = rowOf(point.latitude);
  const centreColumn = columnOf(point.longitude);
  for (let row = centreRow - reachRows; row <= centreRow + reachRows; row++) {
    if (row < 0 || row >= ROWS) continue;
    const cos = Math.max(0.01, Math.cos((cellLatitude(row) * Math.PI) / 180));
    const reachColumns = Math.min(COLUMNS / 2, Math.ceil(radiusNm / (CELL_DEG * NM_PER_DEG * cos)));
    for (let offset = -reachColumns; offset <= reachColumns; offset++) {
      const column = (((centreColumn + offset) % COLUMNS) + COLUMNS) % COLUMNS;
      const cell = { latitude: cellLatitude(row), longitude: cellLongitude(column) };
      if (distanceNm(point, cell) <= radiusNm) grid[row * COLUMNS + column] = 1;
    }
  }
}

/** Marks the margin along every border and coast of the polygon. */
function fillMargin(grid: Uint8Array, polygon: CountryPolygon, radiusNm: number): void {
  for (const ring of polygon.rings) {
    for (let i = 0; i + 3 < ring.length; i += 2) {
      const from = { longitude: ring[i] ?? 0, latitude: ring[i + 1] ?? 0 };
      const to = { longitude: ring[i + 2] ?? 0, latitude: ring[i + 3] ?? 0 };
      const steps = Math.max(1, Math.ceil(distanceNm(from, to) / BORDER_STEP_NM));
      for (let step = 0; step <= steps; step++)
        markAround(grid, intermediatePoint(from, to, step / steps), radiusNm);
    }
  }
}

function buildMask(codes: ReadonlySet<string>, marginNm: number): AvoidMask {
  const grid = new Uint8Array(COLUMNS * ROWS);
  const radius = marginNm + CELL_HALF_DIAGONAL_NM + BORDER_STEP_NM / 2;
  for (const polygon of countryPolygons(codes)) {
    fillInterior(grid, polygon);
    fillMargin(grid, polygon, radius);
  }
  const isBlocked = (point: GeoPoint) =>
    grid[rowOf(point.latitude) * COLUMNS + columnOf(point.longitude)] === 1;
  const crosses = (from: GeoPoint, to: GeoPoint) => {
    const steps = Math.max(1, Math.ceil(distanceNm(from, to) / SEGMENT_STEP_NM));
    for (let step = 0; step <= steps; step++)
      if (isBlocked(intermediatePoint(from, to, step / steps))) return true;
    return false;
  };
  return { isBlocked, crosses };
}

const masks = new LRUCache<string, AvoidMask>(4);

/** The mask for these countries (ISO alpha-2 codes, loaded with loadCountries) and margin. */
export function avoidMask(codes: readonly string[], marginNm: number): AvoidMask {
  const key = `${[...codes].sort().join(",")}|${String(marginNm)}`;
  const cached = masks.get(key);
  if (cached) return cached;
  const mask = buildMask(new Set(codes), marginNm);
  masks.set(key, mask);
  return mask;
}
