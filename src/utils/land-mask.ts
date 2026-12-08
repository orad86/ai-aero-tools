// Land/water checks against bundled Natural Earth land polygons (src/data/land-polygons.ts).
// Accuracy is about 1 km: fine for planning, not for navigation.

import type { LandPolygon } from "../data/land-polygons";

const NM_PER_DEGREE = 60;

let polygons: LandPolygon[] | null = null;

/** Load the land polygons once (about 800 KB, so only when first needed). */
export async function loadLandMask(): Promise<void> {
  if (!polygons) polygons = (await import("../data/land-polygons")).LAND_POLYGONS;
}

function requirePolygons(): LandPolygon[] {
  if (!polygons) throw new Error("Land mask not loaded: call loadLandMask() first");
  return polygons;
}

/** Ray casting on a flat [lon, lat, ...] ring. */
function isInsideRing(lon: number, lat: number, ring: number[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i],
      yi = ring[i + 1],
      xj = ring[j],
      yj = ring[j + 1];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** True when the position is over land (lakes count as water). */
export function isOverLand(lat: number, lon: number): boolean {
  for (const { bbox, rings } of requirePolygons()) {
    if (lon < bbox[0] || lat < bbox[1] || lon > bbox[2] || lat > bbox[3]) continue;
    const [outline, ...holes] = rings;
    if (outline && isInsideRing(lon, lat, outline) && !holes.some((h) => isInsideRing(lon, lat, h)))
      return true;
  }
  return false;
}

/** Distance in nm from (x, y) to segment (ax, ay)-(bx, by), all in local nm coordinates. */
function distanceToSegment(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax,
    dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/**
 * Distance in nm from the position to the nearest coastline, searching up to
 * `maxNm`. Returns `maxNm` when no coast is that close. Uses a local flat
 * projection, accurate to a few percent within a few hundred nm.
 */
export function distanceToCoastNm(lat: number, lon: number, maxNm = 500): number {
  const lonScale = Math.cos((lat * Math.PI) / 180) * NM_PER_DEGREE;
  const marginLat = maxNm / NM_PER_DEGREE;
  const marginLon = maxNm / Math.max(lonScale, 1);
  let nearest = maxNm;
  for (const { bbox, rings } of requirePolygons()) {
    if (
      lon < bbox[0] - marginLon ||
      lon > bbox[2] + marginLon ||
      lat < bbox[1] - marginLat ||
      lat > bbox[3] + marginLat
    )
      continue;
    for (const ring of rings) {
      for (let i = 0; i + 3 < ring.length; i += 2) {
        const ax = (ring[i] - lon) * lonScale,
          ay = (ring[i + 1] - lat) * NM_PER_DEGREE;
        const bx = (ring[i + 2] - lon) * lonScale,
          by = (ring[i + 3] - lat) * NM_PER_DEGREE;
        nearest = Math.min(nearest, distanceToSegment(0, 0, ax, ay, bx, by));
      }
    }
  }
  return nearest;
}
