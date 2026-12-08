// Terrain elevation tiles: Mapzen Terrarium PNGs on AWS Open Data (Tilezen joerd), Web Mercator,
// 256 px, zoom 0-15. Each pixel encodes elevation = R × 256 + G + B / 256 − 32768 metres
// (https://github.com/tilezen/joerd/blob/master/docs/formats.md).

import { PNG } from "pngjs";

import { USER_AGENT } from "../../../utils/user-agent";
import { TILE_SIZE_PX, type TileAddress } from "../../../utils/web-mercator";

export const TERRAIN_HOSTS = ["s3.amazonaws.com"];
export const TERRAIN_ATTRIBUTION =
  "Terrain: Mapzen Terrarium tiles (Tilezen joerd) on AWS Open Data, from SRTM, GMTED2010, ETOPO1, NED and EU-DEM; see https://github.com/tilezen/joerd/blob/master/docs/attribution.md";
const TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const TIMEOUT_MS = 30_000;

/** Elevation, metres, of the RGBA pixel starting at `offset`. */
export function terrariumElevationM(pixels: Buffer, offset: number): number {
  const red = pixels[offset] ?? 0;
  const green = pixels[offset + 1] ?? 0;
  const blue = pixels[offset + 2] ?? 0;
  return red * 256 + green + blue / 256 - 32768;
}

const request = (url: string) =>
  fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });

/** RGBA pixels of one terrain tile. A connection failure is retried once. */
export async function fetchTerrainTile(tile: TileAddress): Promise<Buffer> {
  const url = `${TILE_URL}/${String(tile.zoom)}/${String(tile.x)}/${String(tile.y)}.png`;
  const response = await request(url).catch(() => request(url));
  if (!response.ok) {
    throw new Error(
      `Terrain tiles unavailable (HTTP ${String(response.status)} for tile ${String(tile.zoom)}/${String(tile.x)}/${String(tile.y)}); try again later.`,
    );
  }
  let png: PNG;
  try {
    png = PNG.sync.read(Buffer.from(await response.arrayBuffer()));
  } catch {
    throw new Error("The terrain tile host returned something other than a PNG; try again later.");
  }
  if (png.width !== TILE_SIZE_PX || png.height !== TILE_SIZE_PX)
    throw new Error("Terrain tile has an unexpected size");
  return png.data;
}
