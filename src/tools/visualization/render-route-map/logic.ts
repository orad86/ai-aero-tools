// render_route_map: a route on a Web Mercator map, legs drawn as great circles.

import {
  distanceNm,
  initialBearingDeg,
  intermediatePoint,
  round,
  type GeoPoint,
} from "../../../utils/geodesy";
import type { RoutePoint } from "../../flight-planning/shared/schemas";
import { renderBasemap, type BasemapInfo } from "../shared/basemap";
import { renderPage } from "../shared/page";
import { fitView, unwrapLongitudes } from "../shared/view";
import { labelOf, routeMapSvg } from "./draw";
import type { RenderRouteMapInput } from "./schema";

/** Each leg is drawn through points at most this far apart, so great circles curve. */
const TRACK_STEP_NM = 25;
const PADDING_PX = 40;

export interface RouteLeg {
  from: string;
  to: string;
  distanceNm: number;
  /** Initial great-circle course, degrees true. */
  trueCourseDeg: number;
}

export interface RouteMapResult {
  svg: string;
  html: string;
  totalDistanceNm: number;
  legs: RouteLeg[];
  basemap: BasemapInfo | null;
  notes: string[];
}

function legsOf(points: readonly RoutePoint[]): RouteLeg[] {
  return points.slice(1).map((to, index) => {
    const from = points[index] ?? to;
    return {
      from: labelOf(from, index),
      to: labelOf(to, index + 1),
      distanceNm: round(distanceNm(from, to), 1),
      trueCourseDeg: round(initialBearingDeg(from, to)),
    };
  });
}

/** The great circle from a to b as points TRACK_STEP_NM apart (a included, b not). */
function greatCircle(from: GeoPoint, to: GeoPoint): GeoPoint[] {
  const steps = Math.max(1, Math.ceil(distanceNm(from, to) / TRACK_STEP_NM));
  return Array.from({ length: steps }, (_, step) => intermediatePoint(from, to, step / steps));
}

/** The whole track, longitudes continuous across the antimeridian. */
export function trackOf(points: readonly GeoPoint[]): GeoPoint[] {
  const track = points.slice(1).flatMap((to, index) => greatCircle(points[index] ?? to, to));
  const last = points[points.length - 1];
  return unwrapLongitudes(last ? [...track, last] : track);
}

/** The alternate with its longitude moved to within 180° of the destination's. */
function nearOf(destination: GeoPoint | undefined, alternate: RoutePoint): RoutePoint {
  if (!destination) return alternate;
  const [, near] = unwrapLongitudes([destination, alternate]);
  return { ...alternate, longitude: near?.longitude ?? alternate.longitude };
}

/** The route map as SVG and an HTML page, with the legs it shows. */
export async function renderRouteMap(input: RenderRouteMapInput): Promise<RouteMapResult> {
  const track = trackOf(input.routePoints);
  const route = unwrapLongitudes(input.routePoints);
  const destination = route[route.length - 1];
  const alternates = (input.alternates ?? []).map((alternate) => nearOf(destination, alternate));
  const size = { widthPx: input.widthPx, heightPx: input.heightPx, paddingPx: PADDING_PX };
  const view = fitView([...track, ...alternates], size);
  const basemap = input.includeBasemap ? await renderBasemap(view) : null;
  const svg = routeMapSvg({ view, track, route, alternates, basemapSvg: basemap?.svg ?? "" });
  const legs = legsOf(input.routePoints);
  const title = input.title ?? "Route Map";
  return {
    svg,
    html: renderPage({ title, svg }),
    totalDistanceNm: round(
      legs.reduce((sum, leg) => sum + leg.distanceNm, 0),
      1,
    ),
    legs,
    basemap: basemap
      ? {
          tileCount: basemap.tileCount,
          isEmbedded: basemap.isEmbedded,
          failedTileCount: basemap.failedTileCount,
        }
      : null,
    notes: [
      "Legs are great circles; distances and initial courses are spherical-earth (true).",
      ...(basemap?.notes ?? []),
    ],
  };
}
