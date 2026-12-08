// A Web Mercator (EPSG:3857) map view: fits points into an SVG of a given size and projects
// positions to SVG pixels. World pixels follow the OpenStreetMap slippy-map scheme (256 px tiles,
// https://wiki.openstreetmap.org/wiki/Slippy_map_tilenames), so the basemap tiles line up.

import { destinationPoint, type GeoPoint } from "../../../utils/geodesy";
import { TILE_SIZE_PX, tileCoordinates } from "../../../utils/web-mercator";

/** Web Mercator stops at ±85.0511° (the square world). */
const MAX_MERCATOR_LATITUDE_DEG = 85.05112878;
const MIN_ZOOM = 1;
const MAX_ZOOM = 11;
/** Fraction of the points' extent added on each side, and the least margin, degrees. */
const MARGIN_FRACTION = 0.1;
const MIN_MARGIN_DEG = 0.05;
const NORTH_DEG = 0;

export interface SvgPoint {
  x: number;
  y: number;
}

export interface MapView {
  zoom: number;
  widthPx: number;
  heightPx: number;
  /** Margin around the map area, pixels. */
  paddingPx: number;
  /** SVG pixels per world pixel at this zoom (1 to 2). */
  scale: number;
  /** World pixel at SVG (0, 0). */
  originX: number;
  originY: number;
}

export interface ViewSize {
  widthPx: number;
  heightPx: number;
  paddingPx: number;
}

/** World pixel of a position at a zoom; longitudes outside ±180 continue past the edge. */
export function worldPixel(point: GeoPoint, zoom: number): SvgPoint {
  const latitude = Math.max(
    -MAX_MERCATOR_LATITUDE_DEG,
    Math.min(MAX_MERCATOR_LATITUDE_DEG, point.latitude),
  );
  const tile = tileCoordinates({ latitude, longitude: point.longitude }, zoom);
  return { x: tile.x * TILE_SIZE_PX, y: tile.y * TILE_SIZE_PX };
}

interface Extent {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function paddedCorners(points: readonly GeoPoint[]): [GeoPoint, GeoPoint] {
  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);
  const [south, north] = [Math.min(...latitudes), Math.max(...latitudes)];
  const [west, east] = [Math.min(...longitudes), Math.max(...longitudes)];
  const latMargin = Math.max((north - south) * MARGIN_FRACTION, MIN_MARGIN_DEG);
  const lonMargin = Math.max((east - west) * MARGIN_FRACTION, MIN_MARGIN_DEG);
  return [
    { latitude: north + latMargin, longitude: west - lonMargin },
    { latitude: south - latMargin, longitude: east + lonMargin },
  ];
}

function extentAt(corners: [GeoPoint, GeoPoint], zoom: number): Extent {
  const topLeft = worldPixel(corners[0], zoom);
  const bottomRight = worldPixel(corners[1], zoom);
  return { minX: topLeft.x, maxX: bottomRight.x, minY: topLeft.y, maxY: bottomRight.y };
}

/** The highest zoom at which the extent fits the map area, so tiles are drawn at 1-2x. */
function zoomFor(corners: [GeoPoint, GeoPoint], mapWidth: number, mapHeight: number): number {
  for (let zoom = MAX_ZOOM; zoom > MIN_ZOOM; zoom--) {
    const extent = extentAt(corners, zoom);
    if (extent.maxX - extent.minX <= mapWidth && extent.maxY - extent.minY <= mapHeight)
      return zoom;
  }
  return MIN_ZOOM;
}

/** The view that shows every point, centred, with a margin. Needs at least one point. */
export function fitView(points: readonly GeoPoint[], size: ViewSize): MapView {
  const mapWidth = size.widthPx - 2 * size.paddingPx;
  const mapHeight = size.heightPx - 2 * size.paddingPx;
  const corners = paddedCorners(points);
  const zoom = zoomFor(corners, mapWidth, mapHeight);
  const extent = extentAt(corners, zoom);
  const scale = Math.min(
    mapWidth / (extent.maxX - extent.minX),
    mapHeight / (extent.maxY - extent.minY),
  );
  const centerX = (extent.minX + extent.maxX) / 2;
  const centerY = (extent.minY + extent.maxY) / 2;
  return {
    zoom,
    ...size,
    scale,
    originX: centerX - size.widthPx / 2 / scale,
    originY: centerY - size.heightPx / 2 / scale,
  };
}

/** SVG pixel of a position. */
export function project(view: MapView, point: GeoPoint): SvgPoint {
  const world = worldPixel(point, view.zoom);
  return { x: (world.x - view.originX) * view.scale, y: (world.y - view.originY) * view.scale };
}

/** A distance north of a position as SVG pixels (Mercator stretches it with latitude). */
export function nmToPx(view: MapView, at: GeoPoint, distanceNm: number): number {
  const north = destinationPoint(at, NORTH_DEG, distanceNm);
  return Math.abs(project(view, at).y - project(view, north).y);
}

/**
 * Longitudes made continuous along a sequence: each is moved by ±360° to within 180° of the one
 * before, so a track across the antimeridian is drawn the short way.
 */
export function unwrapLongitudes<T extends GeoPoint>(points: readonly T[]): T[] {
  const result: T[] = [];
  let previous: number | undefined;
  for (const point of points) {
    let longitude = point.longitude;
    if (previous !== undefined) longitude += 360 * Math.round((previous - longitude) / 360);
    result.push({ ...point, longitude });
    previous = longitude;
  }
  return result;
}
