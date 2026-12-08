// RainViewer public weather-maps API (https://www.rainviewer.com/api.html). Since 2026-01-01 it serves
// only the Universal Blue colour scheme up to zoom 7, at most 100 requests per IP per minute, for
// personal and educational use, with the attribution "Weather data by RainViewer".

import { PNG } from "pngjs";
import { z } from "zod";

import { USER_AGENT } from "../../../utils/user-agent";
import { TILE_SIZE_PX, type TileAddress } from "../../../utils/web-mercator";

export const RAINVIEWER_HOSTS = ["api.rainviewer.com", "tilecache.rainviewer.com"];
export const RAINVIEWER_ATTRIBUTION = "Weather data by RainViewer (https://www.rainviewer.com/)";
const INDEX_URL = "https://api.rainviewer.com/public/weather-maps.json";
const TIMEOUT_MS = 15_000;
const UNIVERSAL_BLUE_SCHEME = 2;

const weatherMaps = z.object({
  host: z.url(),
  // A path such as "/v2/radar/de781f9e4839"; anything else could point the tile URL elsewhere.
  radar: z.object({
    past: z.array(z.object({ time: z.number(), path: z.string().regex(/^\/v2\/radar\/[\w-]+$/) })),
  }),
});

export interface RadarFrame {
  host: string;
  path: string;
  timeUtc: string;
}

async function get(url: string): Promise<Response> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(
      `RainViewer answered HTTP ${String(response.status)} for ${new URL(url).pathname}`,
    );
  return response;
}

/** The newest radar frame. */
export async function latestRadarFrame(): Promise<RadarFrame> {
  const index = weatherMaps.parse(await (await get(INDEX_URL)).json());
  const frames = [...index.radar.past].sort((first, second) => second.time - first.time);
  const latest = frames[0];
  if (!latest)
    throw new Error("RainViewer has no radar frame right now; try again in a few minutes.");
  if (new URL(index.host).hostname !== "tilecache.rainviewer.com")
    throw new Error(`Unexpected RainViewer tile host ${index.host}`);
  return {
    host: index.host,
    path: latest.path,
    timeUtc: new Date(latest.time * 1000).toISOString(),
  };
}

async function getPixels(url: string): Promise<Buffer> {
  const png = PNG.sync.read(Buffer.from(await (await get(url)).arrayBuffer()));
  if (png.width !== TILE_SIZE_PX || png.height !== TILE_SIZE_PX)
    throw new Error("RainViewer tile has an unexpected size");
  return png.data;
}

/** RGBA pixels of a radar tile: Universal Blue, unsmoothed (exact table colours), snow shown. */
export function fetchRadarTile(frame: RadarFrame, tile: TileAddress): Promise<Buffer> {
  const { zoom, x, y } = tile;
  return getPixels(
    `${frame.host}${frame.path}/${String(TILE_SIZE_PX)}/${String(zoom)}/${String(x)}/${String(y)}/${String(UNIVERSAL_BLUE_SCHEME)}/0_1.png`,
  );
}

/** RGBA pixels of the coverage mask: opaque where no radar covers the area, transparent where one does. */
export function fetchCoverageTile(frame: RadarFrame, tile: TileAddress): Promise<Buffer> {
  const { zoom, x, y } = tile;
  return getPixels(
    `${frame.host}/v2/coverage/0/${String(TILE_SIZE_PX)}/${String(zoom)}/${String(x)}/${String(y)}/0/0_0.png`,
  );
}
