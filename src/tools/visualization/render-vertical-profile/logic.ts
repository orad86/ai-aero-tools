// render_vertical_profile: a planned profile against terrain, weather, airspace and winds.

import { renderPage } from "../shared/page";
import { terrainClearance, type TerrainClearance } from "./clearance";
import { profileSvg, type Chart } from "./draw";
import { axisOf } from "./scale";
import type { RenderVerticalProfileInput } from "./schema";

const DISTANCE_TICKS = 8;
const ALTITUDE_TICKS = 6;
/** Headroom above the highest thing drawn, as a fraction of the altitude span. */
const HEADROOM = 0.08;

export interface VerticalProfileResult {
  svg: string;
  html: string;
  totalDistanceNm: number;
  maxAltitudeFt: number;
  /** Least clearance of the profile above the terrain given; null without terrain. */
  terrainClearance: TerrainClearance | null;
  notes: string[];
}

/** Every distance and altitude drawn, so nothing falls off the chart. */
function extents(input: RenderVerticalProfileInput) {
  const bands = [...(input.weatherZones ?? []), ...(input.airspaceZones ?? [])];
  const distances = [
    ...input.profilePoints.map((point) => point.distanceNm),
    ...(input.terrain ?? []).map((point) => point.distanceNm),
    ...(input.winds ?? []).map((wind) => wind.distanceNm),
    ...bands.flatMap((band) => [band.startDistanceNm, band.endDistanceNm]),
  ];
  const altitudes = [
    0,
    ...input.profilePoints.map((point) => point.altitudeFt),
    ...(input.terrain ?? []).map((point) => point.elevationFt),
    ...(input.winds ?? []).map((wind) => wind.altitudeFt),
    ...bands.flatMap((band) => [band.floorFt, band.ceilingFt]),
  ];
  return { distances, altitudes };
}

function chartOf(input: RenderVerticalProfileInput): Chart {
  const { distances, altitudes } = extents(input);
  const low = Math.min(...altitudes);
  const high = Math.max(...altitudes);
  const headroom = (high - low) * HEADROOM;
  return {
    widthPx: input.widthPx,
    heightPx: input.heightPx,
    distance: axisOf(Math.min(...distances), Math.max(...distances), DISTANCE_TICKS),
    altitude: axisOf(low, high + headroom, ALTITUDE_TICKS),
  };
}

function clearanceOf(input: RenderVerticalProfileInput): TerrainClearance | null {
  if (!input.terrain) return null;
  const profile = input.profilePoints.map((point) => ({
    distanceNm: point.distanceNm,
    value: point.altitudeFt,
  }));
  const terrain = [...input.terrain]
    .sort((first, second) => first.distanceNm - second.distanceNm)
    .map((point) => ({ distanceNm: point.distanceNm, value: point.elevationFt }));
  return terrainClearance(profile, terrain);
}

function notesOf(input: RenderVerticalProfileInput, clearance: TerrainClearance | null): string[] {
  const notes: string[] = [];
  if (input.terrain && clearance === null)
    notes.push(
      "The terrain given does not cover the profile between its first and last points; no clearance computed.",
    );
  if (clearance)
    notes.push(
      "Terrain clearance is checked between the first and last profile points, at the terrain samples and profile points given, both interpolated linearly: a peak between samples reads lower than it is.",
    );
  if (clearance && clearance.minimumFt < 0)
    notes.push(
      `The profile is ${String(-clearance.minimumFt)} ft below the terrain at ${String(clearance.atDistanceNm)} NM.`,
    );
  if (input.winds?.length)
    notes.push(
      "Wind barbs are drawn north-up, Northern Hemisphere convention (barbs on the clockwise side).",
    );
  return notes;
}

/** The profile chart as SVG and an HTML page. */
export function renderVerticalProfile(input: RenderVerticalProfileInput): VerticalProfileResult {
  const chart = chartOf(input);
  const title = input.title ?? "Vertical Profile";
  const svg = profileSvg(chart, input, title);
  const clearance = clearanceOf(input);
  const last = input.profilePoints[input.profilePoints.length - 1];
  return {
    svg,
    html: renderPage({ title, svg }),
    totalDistanceNm: last?.distanceNm ?? 0,
    maxAltitudeFt: Math.max(...input.profilePoints.map((point) => point.altitudeFt)),
    terrainClearance: clearance,
    notes: notesOf(input, clearance),
  };
}
