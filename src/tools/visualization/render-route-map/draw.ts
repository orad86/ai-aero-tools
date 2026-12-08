// The route map SVG: map area, basemap, track, alternates and point markers.

import type { GeoPoint } from "../../../utils/geodesy";
import type { RoutePoint } from "../../flight-planning/shared/schemas";
import { MAP_CLIP_ID, fmt, mapClipDefs, pathOf, svgOpen, svgText } from "../shared/svg";
import { project, type MapView } from "../shared/view";

/** The point's identifier, else its position in the route (P1, P2, …). */
export const labelOf = (point: RoutePoint, index: number) =>
  point.identifier ?? `P${String(index + 1)}`;

const TRACK_COLOR = "#2563eb";
const DEPARTURE_COLOR = "#10b981";
const DESTINATION_COLOR = "#ef4444";
const ALTERNATE_COLOR = "#f59e0b";

export interface RouteMapDrawing {
  view: MapView;
  track: GeoPoint[];
  route: RoutePoint[];
  alternates: RoutePoint[];
  basemapSvg: string;
}

function markerColor(index: number, count: number): string {
  if (index === 0) return DEPARTURE_COLOR;
  return index === count - 1 ? DESTINATION_COLOR : TRACK_COLOR;
}

function pointMarkers(view: MapView, route: readonly RoutePoint[]): string {
  return route
    .map((point, index) => {
      const { x, y } = project(view, point);
      const isEnd = index === 0 || index === route.length - 1;
      const radius = isEnd ? 7 : 4;
      return (
        `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${String(radius)}" fill="${markerColor(index, route.length)}" stroke="white" stroke-width="2"/>` +
        svgText(labelOf(point, index), {
          x,
          y: y - radius - 4,
          size: isEnd ? 12 : 10,
          isBold: isEnd,
        })
      );
    })
    .join("");
}

function alternateMarks(
  view: MapView,
  destination: GeoPoint | undefined,
  alternates: readonly RoutePoint[],
): string {
  if (!destination) return "";
  const from = project(view, destination);
  return alternates
    .map((alternate, index) => {
      const { x, y } = project(view, alternate);
      const label = alternate.identifier ?? `ALTN${String(index + 1)}`;
      return (
        `<path d="${pathOf([from, { x, y }])}" stroke="${ALTERNATE_COLOR}" stroke-width="2" stroke-dasharray="6 4" fill="none"/>` +
        `<rect x="${fmt(x - 5)}" y="${fmt(y - 5)}" width="10" height="10" transform="rotate(45 ${fmt(x)} ${fmt(y)})" fill="${ALTERNATE_COLOR}" stroke="white" stroke-width="1.5"/>` +
        svgText(label, { x, y: y - 10, size: 10, fill: "#92400e" })
      );
    })
    .join("");
}

/** The complete SVG. */
export function routeMapSvg(drawing: RouteMapDrawing): string {
  const { view } = drawing;
  const track = drawing.track.map((point) => project(view, point));
  return (
    svgOpen(view.widthPx, view.heightPx) +
    mapClipDefs(view.widthPx, view.heightPx, view.paddingPx) +
    `<rect width="${String(view.widthPx)}" height="${String(view.heightPx)}" fill="#f8fafc"/>` +
    `<rect x="${String(view.paddingPx)}" y="${String(view.paddingPx)}" width="${String(view.widthPx - 2 * view.paddingPx)}" height="${String(view.heightPx - 2 * view.paddingPx)}" fill="#eef2f7"/>` +
    drawing.basemapSvg +
    `<g clip-path="url(#${MAP_CLIP_ID})">` +
    `<path d="${pathOf(track)}" stroke="${TRACK_COLOR}" stroke-width="3" fill="none" stroke-linejoin="round"/>` +
    alternateMarks(view, drawing.route[drawing.route.length - 1], drawing.alternates) +
    pointMarkers(view, drawing.route) +
    `</g></svg>`
  );
}
