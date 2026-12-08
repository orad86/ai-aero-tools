// calculate_minimum_safe_altitude: highest terrain within a radius, plus a fixed clearance,
// rounded up to the next 100 ft (as ICAO PANS-OPS, Doc 8168, rounds minimum sector altitudes).
// Every terrain pixel whose centre lies inside the circle is read, at the finest zoom (12 or less)
// that needs no more than 16 tiles.

import { distanceNm, initialBearingDeg, round, type GeoPoint } from "../../../utils/geodesy";
import {
  pixelCenter,
  tilesCoveringCircle,
  TILE_SIZE_PX,
  type TileAddress,
} from "../../../utils/web-mercator";
import { wholeCourseDeg } from "../shared/route-legs";
import type { CalculateMinimumSafeAltitudeInput } from "./schema";
import { fetchTerrainTile, terrariumElevationM, TERRAIN_ATTRIBUTION } from "./terrain";

const MAX_ZOOM = 12;
const MAX_TILES = 16;
/** Tiles fetched at once: more parallel connections to the tile host time out. */
const PARALLEL_FETCHES = 4;
const FEET_PER_METRE = 1 / 0.3048;
/** Web Mercator ground size of a pixel at zoom 0 on the equator, metres (2π × 6378137 / 256). */
const METRES_PER_PIXEL_ZOOM_0 = 156_543.034;

interface Circle {
  center: GeoPoint;
  radiusNm: number;
}

interface Peak {
  elevationM: number;
  position: GeoPoint;
}

export interface MinimumSafeAltitudeResult {
  latitude: number;
  longitude: number;
  radiusNm: number;
  clearanceFt: number;
  highestTerrainFt: number;
  highestPoint: { latitude: number; longitude: number; distanceNm: number; bearingDeg: number };
  minimumSafeAltitudeFt: number;
  /** Ground size of one terrain sample at the centre's latitude, metres. */
  gridResolutionM: number;
  tileZoom: number;
  tileCount: number;
  method: string;
  notes: string[];
  attribution: string;
}

/** The finest zoom whose tiles over the circle number no more than MAX_TILES. */
export function chooseZoom(circle: Circle): number {
  for (let zoom = MAX_ZOOM; zoom > 0; zoom -= 1) {
    if (tilesCoveringCircle(circle.center, circle.radiusNm, zoom).length <= MAX_TILES) return zoom;
  }
  return 0;
}

/** Highest pixel of a tile whose centre is inside the circle, or null when none is. */
export function highestInTile(pixels: Buffer, tile: TileAddress, circle: Circle): Peak | null {
  let best: Peak | null = null;
  for (let py = 0; py < TILE_SIZE_PX; py += 1) {
    for (let px = 0; px < TILE_SIZE_PX; px += 1) {
      const position = pixelCenter(tile, px, py);
      if (distanceNm(circle.center, position) > circle.radiusNm) continue;
      const elevationM = terrariumElevationM(pixels, (py * TILE_SIZE_PX + px) * 4);
      if (!best || elevationM > best.elevationM) best = { elevationM, position };
    }
  }
  return best;
}

async function highestTerrain(circle: Circle, tiles: readonly TileAddress[]): Promise<Peak> {
  const peaks: (Peak | null)[] = [];
  for (let start = 0; start < tiles.length; start += PARALLEL_FETCHES) {
    const batch = tiles.slice(start, start + PARALLEL_FETCHES);
    peaks.push(
      ...(await Promise.all(
        batch.map(async (tile) => highestInTile(await fetchTerrainTile(tile), tile, circle)),
      )),
    );
  }
  const peak = peaks.reduce<Peak | null>(
    (best, candidate) =>
      candidate && (!best || candidate.elevationM > best.elevationM) ? candidate : best,
    null,
  );
  if (!peak) throw new Error("No terrain sample fell inside the circle; use a larger radiusNm.");
  return peak;
}

export async function calculateMinimumSafeAltitude(
  input: CalculateMinimumSafeAltitudeInput,
): Promise<MinimumSafeAltitudeResult> {
  const circle: Circle = {
    center: { latitude: input.latitude, longitude: input.longitude },
    radiusNm: input.radiusNm,
  };
  const zoom = chooseZoom(circle);
  const tiles = tilesCoveringCircle(circle.center, circle.radiusNm, zoom);
  const peak = await highestTerrain(circle, tiles);
  // Terrarium encodes sea-floor depth; over open water the surface is sea level.
  const isBelowSeaLevel = peak.elevationM < 0;
  const highestTerrainFt = isBelowSeaLevel ? 0 : Math.ceil(peak.elevationM * FEET_PER_METRE);
  const gridResolutionM = Math.round(
    (METRES_PER_PIXEL_ZOOM_0 * Math.cos((input.latitude * Math.PI) / 180)) / 2 ** zoom,
  );
  return {
    ...circle.center,
    radiusNm: input.radiusNm,
    clearanceFt: input.clearanceFt,
    highestTerrainFt,
    highestPoint: {
      latitude: round(peak.position.latitude, 4),
      longitude: round(peak.position.longitude, 4),
      distanceNm: round(distanceNm(circle.center, peak.position), 1),
      bearingDeg: wholeCourseDeg(initialBearingDeg(circle.center, peak.position)),
    },
    minimumSafeAltitudeFt: Math.ceil((highestTerrainFt + input.clearanceFt) / 100) * 100,
    gridResolutionM,
    tileZoom: zoom,
    tileCount: tiles.length,
    method: "Highest terrain sample within the radius + clearance, rounded up to the next 100 ft",
    notes: [
      `Terrain only: obstacles (masts, buildings, trees) are not included. Samples are about ${String(gridResolutionM)} m apart, so a summit between samples can read lower than it is.`,
      "Not a published MSA or grid MORA: use the charted values for flight.",
      ...(isBelowSeaLevel
        ? [
            "No terrain above sea level within the radius: highest terrain is taken as sea level (0 ft).",
          ]
        : []),
    ],
    attribution: TERRAIN_ATTRIBUTION,
  };
}
