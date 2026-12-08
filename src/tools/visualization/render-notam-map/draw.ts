// The NOTAM map SVG: polygons, circles and numbered markers over the basemap, and a legend.

import { MAP_CLIP_ID, fmt, mapClipDefs, svgOpen, svgText } from "../shared/svg";
import { nmToPx, project, type MapView } from "../shared/view";
import { toGeoPoint, type PlacedNotam } from "./geometry";
import { FIR_WIDE_RADIUS_NM } from "./schema";

const LEGEND_ROWS = 8;
/** Badges of NOTAMs at one point are laid out in rows of this many, BADGE_STEP_PX apart. */
const BADGES_PER_ROW = 6;
const BADGE_STEP_PX = 20;
const LEGEND_WIDTH_PX = 170;
const LEGEND_ROW_PX = 16;

function shapes(view: MapView, placed: PlacedNotam): string {
  const { geo, color } = placed;
  const center = toGeoPoint(geo.center);
  const at = project(view, center);
  let svg = "";
  if (geo.polygon && geo.polygon.length >= 3) {
    const points = geo.polygon.map((point) => project(view, toGeoPoint(point)));
    svg += `<polygon points="${points.map((point) => `${fmt(point.x)},${fmt(point.y)}`).join(" ")}" fill="${color}" fill-opacity="0.2" stroke="${color}" stroke-width="2"/>`;
  }
  for (const circle of geo.extraCircles ?? []) {
    const c = project(view, toGeoPoint(circle.center));
    svg += `<circle cx="${fmt(c.x)}" cy="${fmt(c.y)}" r="${fmt(Math.max(nmToPx(view, toGeoPoint(circle.center), circle.radiusNm), 2))}" fill="${color}" fill-opacity="0.15" stroke="${color}" stroke-width="2" stroke-dasharray="4 4"/>`;
  }
  if (geo.radiusNm > 0 && geo.radiusNm < FIR_WIDE_RADIUS_NM)
    svg += `<circle cx="${fmt(at.x)}" cy="${fmt(at.y)}" r="${fmt(Math.max(nmToPx(view, center, geo.radiusNm), 2))}" fill="${color}" fill-opacity="0.05" stroke="${color}" stroke-width="1.5"/>`;
  for (const point of geo.extraPoints ?? []) {
    const p = project(view, toGeoPoint(point));
    svg += `<circle cx="${fmt(p.x)}" cy="${fmt(p.y)}" r="3" fill="${color}"/>`;
  }
  return svg;
}

/** The centre dot and the numbered badge; `slot` counts earlier NOTAMs at the same point, whose badges sit beside it. */
function marker(view: MapView, placed: PlacedNotam, slot: number): string {
  const { x, y } = project(view, toGeoPoint(placed.geo.center));
  const badgeX = x + 10 + (slot % BADGES_PER_ROW) * BADGE_STEP_PX;
  const badgeY = y - 10 - Math.floor(slot / BADGES_PER_ROW) * BADGE_STEP_PX;
  return (
    `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="5" fill="${placed.color}" stroke="white" stroke-width="1.5"/>` +
    `<circle cx="${fmt(badgeX)}" cy="${fmt(badgeY)}" r="9" fill="white" stroke="${placed.color}" stroke-width="1.5"/>` +
    svgText(String(placed.number), {
      x: badgeX,
      y: badgeY + 4,
      size: 10,
      isBold: true,
      fill: placed.color,
    })
  );
}

/** Every marker, badges of NOTAMs that share a point (to the pixel) fanned out. */
function markers(view: MapView, mapped: readonly PlacedNotam[]): string {
  const taken = new Map<string, number>();
  return mapped
    .map((placed) => {
      const { x, y } = project(view, toGeoPoint(placed.geo.center));
      const key = `${String(Math.round(x))},${String(Math.round(y))}`;
      const slot = taken.get(key) ?? 0;
      taken.set(key, slot + 1);
      return marker(view, placed, slot);
    })
    .join("");
}

function legend(view: MapView, mapped: readonly PlacedNotam[], colorBy: string): string {
  const groups = new Map<string, { color: string; count: number }>();
  for (const placed of mapped) {
    const entry = groups.get(placed.group) ?? { color: placed.color, count: 0 };
    groups.set(placed.group, { ...entry, count: entry.count + 1 });
  }
  const rows = [...groups.entries()].slice(0, LEGEND_ROWS);
  const hidden = groups.size - rows.length;
  const height = 22 + (rows.length + (hidden > 0 ? 1 : 0)) * LEGEND_ROW_PX;
  const x = view.widthPx - LEGEND_WIDTH_PX - view.paddingPx - 8;
  const y = view.paddingPx + 8;
  const items = rows.map(([group, { color, count }], index) => {
    const rowY = 30 + index * LEGEND_ROW_PX;
    return `<rect x="8" y="${String(rowY - 9)}" width="10" height="10" rx="2" fill="${color}"/>${svgText(`${group} (${String(count)})`, { x: 24, y: rowY, size: 10, anchor: "start" })}`;
  });
  return (
    `<g transform="translate(${fmt(x)} ${fmt(y)})"><rect width="${String(LEGEND_WIDTH_PX)}" height="${String(height)}" rx="4" fill="white" fill-opacity="0.92" stroke="#cbd5e1"/>` +
    svgText(`By ${colorBy}`, { x: 8, y: 15, size: 11, anchor: "start", isBold: true }) +
    items.join("") +
    (hidden > 0
      ? svgText(`+${String(hidden)} more`, {
          x: 24,
          y: 30 + rows.length * LEGEND_ROW_PX,
          size: 10,
          anchor: "start",
          fill: "#64748b",
        })
      : "") +
    "</g>"
  );
}

/** The complete SVG. */
export function notamMapSvg(
  view: MapView,
  mapped: readonly PlacedNotam[],
  options: { basemapSvg: string; colorBy: string },
): string {
  return (
    svgOpen(view.widthPx, view.heightPx) +
    mapClipDefs(view.widthPx, view.heightPx, view.paddingPx) +
    `<rect width="${String(view.widthPx)}" height="${String(view.heightPx)}" fill="#f8fafc"/>` +
    `<rect x="${String(view.paddingPx)}" y="${String(view.paddingPx)}" width="${String(view.widthPx - 2 * view.paddingPx)}" height="${String(view.heightPx - 2 * view.paddingPx)}" fill="#eef2f7"/>` +
    options.basemapSvg +
    `<g clip-path="url(#${MAP_CLIP_ID})">${mapped.map((placed) => shapes(view, placed)).join("")}${markers(view, mapped)}</g>` +
    legend(view, mapped, options.colorBy) +
    "</svg>"
  );
}
