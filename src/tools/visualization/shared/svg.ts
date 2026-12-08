// Small SVG helpers shared by the renderers. Every text value goes through escapeXml.

import { escapeXml } from "../../../utils/escape-xml";

export const MAP_CLIP_ID = "map-area";
export const FONT_FAMILY = "Inter, -apple-system, Segoe UI, Helvetica, Arial, sans-serif";

/** A coordinate to one decimal: enough for screen pixels, and a smaller SVG. */
export const fmt = (value: number): string => String(Math.round(value * 10) / 10);

/** Opening tag with size and viewBox, so the image scales in a page. */
export function svgOpen(widthPx: number, heightPx: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(widthPx)}" height="${String(heightPx)}" viewBox="0 0 ${String(widthPx)} ${String(heightPx)}" font-family="${FONT_FAMILY}">`;
}

/** The clip path of the map area (the SVG minus its padding). */
export function mapClipDefs(widthPx: number, heightPx: number, paddingPx: number): string {
  return `<defs><clipPath id="${MAP_CLIP_ID}"><rect x="${String(paddingPx)}" y="${String(paddingPx)}" width="${String(widthPx - 2 * paddingPx)}" height="${String(heightPx - 2 * paddingPx)}"/></clipPath></defs>`;
}

export interface TextOptions {
  x: number;
  y: number;
  size?: number;
  anchor?: "start" | "middle" | "end";
  fill?: string;
  isBold?: boolean;
}

/** A text element; the content is escaped. A white halo keeps it legible over the basemap. */
export function svgText(content: string, options: TextOptions): string {
  const weight = options.isBold === true ? ` font-weight="bold"` : "";
  return `<text x="${fmt(options.x)}" y="${fmt(options.y)}" font-size="${String(options.size ?? 11)}" text-anchor="${options.anchor ?? "middle"}" fill="${options.fill ?? "#1f2937"}" stroke="white" stroke-width="3" paint-order="stroke"${weight}>${escapeXml(content)}</text>`;
}

/** Points as an SVG path ("M x y L x y …"). */
export function pathOf(points: readonly { x: number; y: number }[]): string {
  return points
    .map((point, index) => `${index === 0 ? "M" : "L"}${fmt(point.x)} ${fmt(point.y)}`)
    .join(" ");
}
