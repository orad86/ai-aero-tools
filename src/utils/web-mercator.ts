// Web Mercator (EPSG:3857) XYZ tile arithmetic, per the OpenStreetMap "Slippy map tilenames" formulas
// (https://wiki.openstreetmap.org/wiki/Slippy_map_tilenames).

import type { GeoPoint } from "./geodesy";

export const TILE_SIZE_PX = 256;
const NM_PER_DEGREE_LATITUDE = 60;

export interface TileAddress {
  zoom: number;
  x: number;
  y: number;
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Fractional tile coordinates of a position. */
export function tileCoordinates(point: GeoPoint, zoom: number): { x: number; y: number } {
  const tiles = 2 ** zoom;
  const latitude = toRadians(point.latitude);
  return {
    x: ((point.longitude + 180) / 360) * tiles,
    y: ((1 - Math.log(Math.tan(latitude) + 1 / Math.cos(latitude)) / Math.PI) / 2) * tiles,
  };
}

/** Position of the centre of pixel (px, py) of a tile. */
export function pixelCenter(tile: TileAddress, px: number, py: number): GeoPoint {
  const tiles = 2 ** tile.zoom;
  const x = tile.x + (px + 0.5) / TILE_SIZE_PX;
  const y = tile.y + (py + 0.5) / TILE_SIZE_PX;
  return {
    latitude: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / tiles))) * 180) / Math.PI,
    longitude: (x / tiles) * 360 - 180,
  };
}

/** Every tile that touches the square around a circle; longitudes wrap at the antimeridian. */
export function tilesCoveringCircle(
  center: GeoPoint,
  radiusNm: number,
  zoom: number,
): TileAddress[] {
  const latitudeSpan = radiusNm / NM_PER_DEGREE_LATITUDE;
  const longitudeSpan = latitudeSpan / Math.max(Math.cos(toRadians(center.latitude)), 0.01);
  const north = Math.min(center.latitude + latitudeSpan, 85);
  const south = Math.max(center.latitude - latitudeSpan, -85);
  const topLeft = tileCoordinates(
    { latitude: north, longitude: center.longitude - longitudeSpan },
    zoom,
  );
  const bottomRight = tileCoordinates(
    { latitude: south, longitude: center.longitude + longitudeSpan },
    zoom,
  );
  const tiles = 2 ** zoom;
  const addresses: TileAddress[] = [];
  for (let y = Math.floor(topLeft.y); y <= Math.floor(bottomRight.y); y += 1) {
    for (let x = Math.floor(topLeft.x); x <= Math.floor(bottomRight.x); x += 1) {
      addresses.push({ zoom, x: ((x % tiles) + tiles) % tiles, y });
    }
  }
  return addresses;
}
