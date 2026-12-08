// The map background: OpenStreetMap-scheme tiles behind the map area, linked by URL or embedded as
// data URIs (AERO_MAP_TILE_URL / AERO_MAP_EMBED_TILES, src/utils/map-tiles.ts), with the
// attribution OSM requires wherever its tiles are shown.

import { escapeXml } from "../../../utils/escape-xml";
import { fetchTileDataUri, mapTileConfig, osmAttributionSvg } from "../../../utils/map-tiles";
import { TILE_SIZE_PX, type TileAddress } from "../../../utils/web-mercator";
import { MAP_CLIP_ID, fmt } from "./svg";
import type { MapView } from "./view";

/** Tiles fetched at once: the OSM tile policy asks clients to keep connections few. */
const FETCH_CONCURRENCY = 2;
/** Time for all embedded tiles; tiles still missing then are left out. */
const EMBED_BUDGET_MS = 20_000;
const TILE_TIMEOUT_MS = 10_000;

export interface BasemapInfo {
  tileCount: number;
  isEmbedded: boolean;
  /** Tiles that could not be fetched (embedded tiles only). */
  failedTileCount: number;
}

export interface Basemap extends BasemapInfo {
  svg: string;
  notes: string[];
}

interface Tile {
  x: number;
  y: number;
  /** x wrapped into [0, 2^zoom) for the tile URL. */
  urlX: number;
}

/** Tiles under the map area (between the paddings). */
function tilesOf(view: MapView): Tile[] {
  const tilesPerSide = 2 ** view.zoom;
  const left = view.originX + view.paddingPx / view.scale;
  const right = view.originX + (view.widthPx - view.paddingPx) / view.scale;
  const top = view.originY + view.paddingPx / view.scale;
  const bottom = view.originY + (view.heightPx - view.paddingPx) / view.scale;
  const tiles: Tile[] = [];
  for (let x = Math.floor(left / TILE_SIZE_PX); x <= Math.floor(right / TILE_SIZE_PX); x++) {
    const firstY = Math.max(0, Math.floor(top / TILE_SIZE_PX));
    const lastY = Math.min(tilesPerSide - 1, Math.floor(bottom / TILE_SIZE_PX));
    for (let y = firstY; y <= lastY; y++)
      tiles.push({ x, y, urlX: ((x % tilesPerSide) + tilesPerSide) % tilesPerSide });
  }
  return tiles;
}

/** Tiles are drawn this much larger, so rounding leaves no hairline seams between them. */
const SEAM_OVERLAP_PX = 0.5;

function imageOf(view: MapView, tile: Tile, href: string): string {
  const size = TILE_SIZE_PX * view.scale + SEAM_OVERLAP_PX;
  const x = (tile.x * TILE_SIZE_PX - view.originX) * view.scale;
  const y = (tile.y * TILE_SIZE_PX - view.originY) * view.scale;
  return `<image href="${href}" x="${fmt(x)}" y="${fmt(y)}" width="${fmt(size)}" height="${fmt(size)}" preserveAspectRatio="none"/>`;
}

/** One attempt within the budget left; null once it is spent. */
async function attempt(fetchUrl: string, tile: TileAddress, deadline: number) {
  const remainingMs = deadline - Date.now();
  if (remainingMs <= 0) return null;
  return fetchTileDataUri(fetchUrl, tile, Math.min(TILE_TIMEOUT_MS, remainingMs));
}

/** One tile, tried twice: the first requests on a cold connection sometimes fail. */
async function fetchTile(fetchUrl: string, tile: TileAddress, deadline: number) {
  return (await attempt(fetchUrl, tile, deadline)) ?? (await attempt(fetchUrl, tile, deadline));
}

async function embeddedImages(view: MapView, tiles: Tile[], fetchUrl: string) {
  const deadline = Date.now() + EMBED_BUDGET_MS;
  const images: (string | null)[] = [];
  for (let start = 0; start < tiles.length; start += FETCH_CONCURRENCY) {
    const batch = tiles.slice(start, start + FETCH_CONCURRENCY);
    const fetched = await Promise.all(
      batch.map((tile) =>
        fetchTile(fetchUrl, { zoom: view.zoom, x: tile.urlX, y: tile.y }, deadline),
      ),
    );
    fetched.forEach((dataUri, index) => {
      const tile = batch[index];
      images.push(dataUri && tile ? imageOf(view, tile, dataUri) : null);
    });
  }
  return images;
}

/** The background tiles, clipped to the map area, and the attribution. */
export async function renderBasemap(view: MapView, config = mapTileConfig()): Promise<Basemap> {
  const tiles = tilesOf(view);
  const images = config.embedTiles
    ? await embeddedImages(view, tiles, config.fetchUrl)
    : tiles.map((tile) =>
        imageOf(
          view,
          tile,
          escapeXml(
            `${config.tileUrl}/${String(view.zoom)}/${String(tile.urlX)}/${String(tile.y)}.png`,
          ),
        ),
      );
  const drawn = images.filter((image): image is string => image !== null);
  const failedTileCount = images.length - drawn.length;
  const notes =
    failedTileCount > 0
      ? [
          `${String(failedTileCount)} of ${String(tiles.length)} basemap tiles could not be fetched; the map is drawn without them.`,
        ]
      : [];
  const attribution =
    drawn.length > 0
      ? osmAttributionSvg(view.widthPx - view.paddingPx - 4, view.heightPx - view.paddingPx - 4)
      : "";
  return {
    svg: `<g clip-path="url(#${MAP_CLIP_ID})">${drawn.join("")}</g>${attribution}`,
    tileCount: tiles.length,
    isEmbedded: config.embedTiles,
    failedTileCount,
    notes,
  };
}
