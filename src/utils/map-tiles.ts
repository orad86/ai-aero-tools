// Map background tiles for the route and NOTAM map renderers.

import { escapeXml } from "./escape-xml";
import { USER_AGENT } from "./user-agent";
import type { TileAddress } from "./web-mercator";

export const OSM_TILE_URL = "https://tile.openstreetmap.org";
export const OSM_ATTRIBUTION = "© OpenStreetMap contributors";

export interface MapTileConfig {
  /** Base URL that serves `{z}/{x}/{y}.png`. Used in `<image href>` when tiles are not embedded. */
  tileUrl: string;
  /** Absolute base URL the server fetches tiles from when embedding them. */
  fetchUrl: string;
  /** Embed tiles as data URIs, so the SVG works offline and in PDFs. */
  embedTiles: boolean;
}

const stripSlash = (url: string) => url.replace(/\/+$/, "");
const isAbsolute = (url: string) => /^https?:\/\//i.test(url);

/**
 * Tile settings from the environment:
 * - `AERO_MAP_TILE_URL`: tile server base URL (default OpenStreetMap). May be a relative path, e.g. `/api/tiles`, for a same-origin proxy.
 * - `AERO_MAP_EMBED_TILES=true`: fetch tiles on the server and embed them.
 *
 * The legacy `ROUTE_MAP_TILE_BASE_URL` (proxy origin, `/api/tiles` appended), `ROUTE_MAP_EMBED_TILES`
 * and `ROUTE_MAP_TILE_FETCH_BASE_URL` are still read when the new variables are unset.
 */
export function mapTileConfig(env: NodeJS.ProcessEnv = process.env): MapTileConfig {
  const tileUrl = stripSlash(setting(env.AERO_MAP_TILE_URL) ?? legacyProxyUrl(env) ?? OSM_TILE_URL);
  const embedTiles = (env.AERO_MAP_EMBED_TILES ?? env.ROUTE_MAP_EMBED_TILES) === "true";
  return { tileUrl, fetchUrl: fetchUrlOf(env, tileUrl), embedTiles };
}

/** An environment value, or undefined when unset or empty. */
const setting = (value: string | undefined) => (value === "" ? undefined : value);

function legacyProxyUrl(env: NodeJS.ProcessEnv): string | undefined {
  const origin = setting(env.ROUTE_MAP_TILE_BASE_URL);
  return origin ? `${stripSlash(origin)}/api/tiles` : undefined;
}

/** Where the server fetches tiles to embed: an absolute AERO_MAP_TILE_URL, the legacy fetch URL, or OSM. */
function fetchUrlOf(env: NodeJS.ProcessEnv, tileUrl: string): string {
  const absoluteTileUrl = isAbsolute(tileUrl) ? tileUrl : undefined;
  const fromNewVariable = setting(env.AERO_MAP_TILE_URL) ? absoluteTileUrl : undefined;
  return stripSlash(
    fromNewVariable ??
      setting(env.ROUTE_MAP_TILE_FETCH_BASE_URL) ??
      absoluteTileUrl ??
      OSM_TILE_URL,
  );
}

/** A map tile is a few tens of kilobytes; anything far larger is not a tile. */
const MAX_TILE_BYTES = 1_000_000;
const TILE_TIMEOUT_MS = 10_000;

const contentType = (response: Response) =>
  (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";

/** The tile as a data URI, or null when the body is not an image or is too large to be a tile. */
async function dataUriOf(response: Response): Promise<string | null> {
  const mimeType = contentType(response);
  if (!response.ok || !mimeType.startsWith("image/")) return null;
  if (Number(response.headers.get("content-length") ?? 0) > MAX_TILE_BYTES) return null;
  const body = Buffer.from(await response.arrayBuffer());
  return body.length > MAX_TILE_BYTES ? null : `data:${mimeType};base64,${body.toString("base64")}`;
}

/**
 * Fetches one tile as a data URI (its own image type), or null on any failure: an HTTP error, a
 * timeout, a body that is not an image, or one over MAX_TILE_BYTES.
 */
export async function fetchTileDataUri(
  baseUrl: string,
  tile: TileAddress,
  timeoutMs = TILE_TIMEOUT_MS,
): Promise<string | null> {
  const path = `${String(tile.zoom)}/${String(tile.x)}/${String(tile.y)}`;
  try {
    const response = await fetch(`${stripSlash(baseUrl)}/${path}.png`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": USER_AGENT },
    });
    return await dataUriOf(response);
  } catch {
    return null;
  }
}

/** The OpenStreetMap attribution, right-aligned at (x, y) in SVG coordinates. Required wherever OSM tiles are shown. */
export function osmAttributionSvg(x: number, y: number): string {
  const text = escapeXml(OSM_ATTRIBUTION);
  const width = 150;
  return (
    `<rect x="${String(x - width - 4)}" y="${String(y - 12)}" width="${String(width + 8)}" height="16" fill="white" fill-opacity="0.8"/>` +
    `<text x="${String(x)}" y="${String(y)}" text-anchor="end" font-size="10" fill="#374151" font-family="sans-serif">${text}</text>`
  );
}
