// The vertical profile SVG: distance across, altitude up; terrain, weather and airspace bands,
// the planned profile, labels and wind barbs.

import { escapeXml } from "../../../utils/escape-xml";
import { fmt, pathOf, svgOpen, svgText } from "../shared/svg";
import { ticksOf, type Axis } from "./scale";
import type { RenderVerticalProfileInput } from "./schema";
import { windBarbSvg } from "./wind-barb";

const MARGIN = { top: 36, right: 24, bottom: 52, left: 64 };
const PROFILE_COLOR = "#2563eb";
const TERRAIN_COLOR = "#8b7355";
const WIND_COLOR = "#047857";
const AIRSPACE_COLOR = "#dc2626";
const WEATHER_COLORS = {
  clouds: "#64748b",
  icing: "#0ea5e9",
  turbulence: "#f59e0b",
  convection: "#9333ea",
};

export interface Chart {
  widthPx: number;
  heightPx: number;
  distance: Axis;
  altitude: Axis;
}

const plotWidth = (chart: Chart) => chart.widthPx - MARGIN.left - MARGIN.right;
const plotHeight = (chart: Chart) => chart.heightPx - MARGIN.top - MARGIN.bottom;

export const xOf = (chart: Chart, distanceNm: number) =>
  MARGIN.left +
  ((distanceNm - chart.distance.min) / (chart.distance.max - chart.distance.min)) *
    plotWidth(chart);
export const yOf = (chart: Chart, altitudeFt: number) =>
  MARGIN.top +
  plotHeight(chart) -
  ((altitudeFt - chart.altitude.min) / (chart.altitude.max - chart.altitude.min)) *
    plotHeight(chart);

function grid(chart: Chart): string {
  const bottom = MARGIN.top + plotHeight(chart);
  const right = MARGIN.left + plotWidth(chart);
  const rows = ticksOf(chart.altitude).map((altitude) => {
    const y = yOf(chart, altitude);
    return `<line x1="${String(MARGIN.left)}" y1="${fmt(y)}" x2="${String(right)}" y2="${fmt(y)}"/>${svgText(altitude.toLocaleString("en-US"), { x: MARGIN.left - 6, y: y + 4, size: 10, anchor: "end", fill: "#475569" })}`;
  });
  const columns = ticksOf(chart.distance).map((distance) => {
    const x = xOf(chart, distance);
    return `<line x1="${fmt(x)}" y1="${String(MARGIN.top)}" x2="${fmt(x)}" y2="${String(bottom)}"/>${svgText(String(distance), { x, y: bottom + 16, size: 10, fill: "#475569" })}`;
  });
  return `<g stroke="#e2e8f0" stroke-width="1">${rows.join("")}${columns.join("")}</g>`;
}

function axes(chart: Chart): string {
  const bottom = MARGIN.top + plotHeight(chart);
  const middleY = MARGIN.top + plotHeight(chart) / 2;
  return (
    `<rect x="${String(MARGIN.left)}" y="${String(MARGIN.top)}" width="${String(plotWidth(chart))}" height="${String(plotHeight(chart))}" fill="none" stroke="#94a3b8"/>` +
    svgText("Distance (NM)", { x: MARGIN.left + plotWidth(chart) / 2, y: bottom + 38, size: 11 }) +
    `<text x="16" y="${fmt(middleY)}" font-size="11" text-anchor="middle" fill="#1f2937" transform="rotate(-90 16 ${fmt(middleY)})">Altitude (ft MSL)</text>`
  );
}

function terrainArea(chart: Chart, terrain: RenderVerticalProfileInput["terrain"]): string {
  if (!terrain) return "";
  const sorted = [...terrain].sort((first, second) => first.distanceNm - second.distanceNm);
  const base = yOf(chart, chart.altitude.min);
  const points = sorted.map((point) => ({
    x: xOf(chart, point.distanceNm),
    y: yOf(chart, point.elevationFt),
  }));
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return "";
  const outline = [{ x: first.x, y: base }, ...points, { x: last.x, y: base }];
  return `<path d="${pathOf(outline)} Z" fill="${TERRAIN_COLOR}" fill-opacity="0.35" stroke="${TERRAIN_COLOR}" stroke-width="1"/>`;
}

interface Band {
  startDistanceNm: number;
  endDistanceNm: number;
  floorFt: number;
  ceilingFt: number;
}

function bandRect(chart: Chart, band: Band, style: string): string {
  const x = xOf(chart, band.startDistanceNm);
  const y = yOf(chart, band.ceilingFt);
  return `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(Math.max(xOf(chart, band.endDistanceNm) - x, 1))}" height="${fmt(Math.max(yOf(chart, band.floorFt) - y, 1))}" ${style}/>`;
}

function zones(chart: Chart, input: RenderVerticalProfileInput): string {
  const weather = (input.weatherZones ?? []).map((zone) => {
    const color = WEATHER_COLORS[zone.kind];
    return bandRect(
      chart,
      zone,
      `fill="${color}" fill-opacity="0.25" stroke="${color}" stroke-dasharray="4 3"`,
    );
  });
  const airspace = (input.airspaceZones ?? []).map(
    (zone) =>
      bandRect(
        chart,
        zone,
        `fill="${AIRSPACE_COLOR}" fill-opacity="0.06" stroke="${AIRSPACE_COLOR}" stroke-dasharray="2 2"`,
      ) +
      svgText(zone.name, {
        x: (xOf(chart, zone.startDistanceNm) + xOf(chart, zone.endDistanceNm)) / 2,
        y: yOf(chart, zone.ceilingFt) + 12,
        size: 9,
        fill: AIRSPACE_COLOR,
      }),
  );
  return weather.join("") + airspace.join("");
}

function profileLine(chart: Chart, points: RenderVerticalProfileInput["profilePoints"]): string {
  const projected = points.map((point) => ({
    x: xOf(chart, point.distanceNm),
    y: yOf(chart, point.altitudeFt),
  }));
  const markers = points.map((point, index) => {
    const at = projected[index] ?? { x: 0, y: 0 };
    const label = point.identifier
      ? svgText(point.identifier, { x: at.x, y: at.y - 8, size: 10, isBold: true, fill: "#1e3a8a" })
      : "";
    return `<circle cx="${fmt(at.x)}" cy="${fmt(at.y)}" r="3.5" fill="${PROFILE_COLOR}" stroke="white" stroke-width="1.5"/>${label}`;
  });
  return `<path d="${pathOf(projected)}" stroke="${PROFILE_COLOR}" stroke-width="3" fill="none" stroke-linejoin="round"/>${markers.join("")}`;
}

function windBarbs(chart: Chart, winds: RenderVerticalProfileInput["winds"]): string {
  return (winds ?? [])
    .map((wind) => {
      const at = { x: xOf(chart, wind.distanceNm), y: yOf(chart, wind.altitudeFt) };
      const label = `${String(Math.round(wind.directionDeg)).padStart(3, "0")}/${String(Math.round(wind.speedKt))}`;
      return (
        windBarbSvg(at, wind, WIND_COLOR) +
        svgText(label, { x: at.x, y: at.y + 14, size: 9, fill: WIND_COLOR })
      );
    })
    .join("");
}

/** The complete SVG. */
export function profileSvg(chart: Chart, input: RenderVerticalProfileInput, title: string): string {
  return (
    svgOpen(chart.widthPx, chart.heightPx) +
    `<rect width="${String(chart.widthPx)}" height="${String(chart.heightPx)}" fill="white"/>` +
    `<title>${escapeXml(title)}</title>` +
    grid(chart) +
    terrainArea(chart, input.terrain) +
    zones(chart, input) +
    profileLine(chart, input.profilePoints) +
    windBarbs(chart, input.winds) +
    axes(chart) +
    "</svg>"
  );
}
