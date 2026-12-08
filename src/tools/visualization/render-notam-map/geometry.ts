// Which NOTAMs go on the map, their colours, and the points the view must show.

import { destinationPoint, type GeoPoint } from "../../../utils/geodesy";
import { notamCategory, type NotamCategory } from "../../../utils/notam/notam-category";
import {
  FIR_WIDE_RADIUS_NM,
  type MapNotam,
  type NotamGeometry,
  type RenderNotamMapInput,
} from "./schema";

export const CATEGORY_COLORS: Record<NotamCategory, string> = {
  critical: "#dc2626",
  operational: "#f59e0b",
  informational: "#2563eb",
};
const LOCATION_PALETTE = [
  "#dc2626",
  "#2563eb",
  "#16a34a",
  "#9333ea",
  "#f59e0b",
  "#0891b2",
  "#db2777",
  "#65a30d",
];
const NO_LOCATION = "?";
const COMPASS_DEG = [0, 90, 180, 270];

export interface PlacedNotam {
  notam: MapNotam;
  geo: NotamGeometry;
  category: NotamCategory;
  color: string;
  /** Legend key: the category or the location. */
  group: string;
  /** Number on the map and in the table, from 1. */
  number: number;
}

export interface Sorted {
  mapped: PlacedNotam[];
  /** FIR-wide NOTAMs left off the map (listed only). */
  firWide: MapNotam[];
  withoutGeometry: MapNotam[];
}

export const toGeoPoint = (point: { lat: number; lon: number }): GeoPoint => ({
  latitude: point.lat,
  longitude: point.lon,
});

function colorOf(
  notam: MapNotam,
  category: NotamCategory,
  context: { colorBy: RenderNotamMapInput["colorBy"]; locations: string[] },
) {
  if (context.colorBy === "category") return { color: CATEGORY_COLORS[category], group: category };
  const location = notam.location ?? NO_LOCATION;
  const index = Math.max(0, context.locations.indexOf(location));
  return { color: LOCATION_PALETTE[index % LOCATION_PALETTE.length] ?? "#6b7280", group: location };
}

type GeoLatLon = NotamGeometry["center"];

/** The geometry with every longitude moved by ±360° to within 180° of the reference, so areas on both sides of the antimeridian are drawn side by side. */
export function nearLongitude(geo: NotamGeometry, referenceDeg: number): NotamGeometry {
  const near = (point: GeoLatLon): GeoLatLon => ({
    ...point,
    lon: point.lon + 360 * Math.round((referenceDeg - point.lon) / 360),
  });
  return {
    ...geo,
    center: near(geo.center),
    polygon: geo.polygon?.map(near),
    extraCircles: geo.extraCircles?.map((circle) => ({ ...circle, center: near(circle.center) })),
    extraPoints: geo.extraPoints?.map(near),
  };
}

/** Splits the NOTAMs into mapped, FIR-wide and without geometry, and numbers the mapped ones. */
export function sortNotams(input: RenderNotamMapInput): Sorted {
  const locations = [...new Set(input.notams.map((notam) => notam.location ?? NO_LOCATION))];
  const referenceDeg = input.notams.find((notam) => notam.geo)?.geo?.center.lon ?? 0;
  const sorted: Sorted = { mapped: [], firWide: [], withoutGeometry: [] };
  for (const notam of input.notams) {
    const geo = notam.geo && nearLongitude(notam.geo, referenceDeg);
    if (!geo) sorted.withoutGeometry.push(notam);
    else if (geo.radiusNm >= FIR_WIDE_RADIUS_NM && !input.includeFirWide)
      sorted.firWide.push(notam);
    else {
      const category = notamCategory(notam);
      sorted.mapped.push({
        notam,
        geo,
        category,
        ...colorOf(notam, category, { colorBy: input.colorBy, locations }),
        number: sorted.mapped.length + 1,
      });
    }
  }
  return sorted;
}

/** The north, east, south and west edges of a circle. */
function circleEdges(center: GeoPoint, radiusNm: number): GeoPoint[] {
  return COMPASS_DEG.map((bearing) => destinationPoint(center, bearing, radiusNm));
}

/** Every point the map must show for a NOTAM: centre, circle edges, polygon and extra points. */
export function extentPoints(geo: NotamGeometry): GeoPoint[] {
  const center = toGeoPoint(geo.center);
  const isFirWide = geo.radiusNm >= FIR_WIDE_RADIUS_NM;
  return [
    center,
    ...(geo.radiusNm > 0 && !isFirWide ? circleEdges(center, geo.radiusNm) : []),
    ...(geo.polygon ?? []).map(toGeoPoint),
    ...(geo.extraCircles ?? []).flatMap((circle) =>
      circleEdges(toGeoPoint(circle.center), circle.radiusNm),
    ),
    ...(geo.extraPoints ?? []).map(toGeoPoint),
  ];
}
