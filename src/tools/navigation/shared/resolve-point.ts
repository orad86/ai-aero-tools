// Resolves an identifier (airport ICAO, fix, navaid or Israeli CVFR point) to a position from the
// bundled data. Many identifiers exist in several places; with `near` the closest one is taken.
// No cache beyond the identifier index: an ambiguous identifier resolves per call, so one route's
// choice never leaks into another's.

import { loadAirwayGraph } from "../../../data/loaders";
import { VFR_WAYPOINTS_IL_BY_ID, isInsideIlFir } from "../../../data/vfr-waypoints-il";
import { distanceNm, type GeoPoint } from "../../../utils/geodesy";
import { coordinatesPoint } from "./coordinates";
import { loadWaypointIndex, type IndexedWaypoint, type WaypointKind } from "./waypoint-index";

export type PointSource = "airports" | "waypoints" | "airway_graph" | "cvfr" | "coordinates";

export interface ResolvedPoint extends GeoPoint {
  identifier: string;
  name: string;
  kind: WaypointKind | "cvfr" | "coordinates";
  source: PointSource;
  /** Other positions in the database with the same identifier (0 when unique). */
  otherMatches: number;
}

export interface ResolveOptions {
  /** Prefer the copy of an ambiguous identifier closest to this position. */
  near?: GeoPoint;
  /** With `near`: no match farther than this. */
  maxDistanceNm?: number;
  /** Consult the Israeli CVFR reporting points first (only when `near` is unset or inside the LLLL FIR). */
  includeCvfr?: boolean;
  /** Consult the airway graph's own positions when the databases do not know the identifier. */
  includeAirwayGraph?: boolean;
}

function cvfrPoint(identifier: string, options: ResolveOptions): ResolvedPoint | null {
  const point = options.includeCvfr ? VFR_WAYPOINTS_IL_BY_ID.get(identifier) : undefined;
  if (!point || (options.near && !isInsideIlFir(options.near))) return null;
  return {
    identifier,
    name: point.name,
    kind: "cvfr",
    source: "cvfr",
    otherMatches: 0,
    ...point.coordinates,
  };
}

function nearest(
  matches: readonly IndexedWaypoint[],
  options: ResolveOptions,
): IndexedWaypoint | null {
  const { near } = options;
  if (!near) return matches[0] ?? null;
  const ranked = [...matches].sort(
    (first, second) => distanceNm(near, first) - distanceNm(near, second),
  );
  const best = ranked[0];
  if (!best) return null;
  return options.maxDistanceNm !== undefined && distanceNm(near, best) > options.maxDistanceNm
    ? null
    : best;
}

async function graphPoint(
  identifier: string,
  options: ResolveOptions,
): Promise<ResolvedPoint | null> {
  if (!options.includeAirwayGraph) return null;
  const position = (await loadAirwayGraph()).coords[identifier];
  if (!position) return null;
  const point = { latitude: position[0], longitude: position[1] };
  if (
    options.near &&
    options.maxDistanceNm !== undefined &&
    distanceNm(options.near, point) > options.maxDistanceNm
  ) {
    return null;
  }
  return {
    identifier,
    name: identifier,
    kind: "fix",
    source: "airway_graph",
    otherMatches: 0,
    ...point,
  };
}

/**
 * The airway graph's copy of an identifier when it is nearer `near` than the database's match: the
 * waypoint database lacks some fixes that share a name with a point elsewhere (DIVLA off Israel is
 * only in the graph; the database has the one in Lithuania).
 */
async function closerGraphPoint(
  identifier: string,
  match: GeoPoint,
  options: ResolveOptions,
): Promise<ResolvedPoint | null> {
  const { near } = options;
  if (!near || !options.includeAirwayGraph) return null;
  const graph = await graphPoint(identifier, options);
  return graph && distanceNm(near, graph) < distanceNm(near, match) ? graph : null;
}

/** The position of an identifier, or null when the bundled data has none (within maxDistanceNm). */
export async function resolvePoint(
  rawIdentifier: string,
  options: ResolveOptions = {},
): Promise<ResolvedPoint | null> {
  const identifier = rawIdentifier.trim().toUpperCase();
  const position = coordinatesPoint(identifier);
  if (position) {
    const kind = "coordinates";
    return { identifier, name: identifier, kind, source: kind, otherMatches: 0, ...position };
  }
  const cvfr = cvfrPoint(identifier, options);
  if (cvfr) return cvfr;
  const index = await loadWaypointIndex();
  const airport = index.airports.get(identifier);
  if (airport) {
    return {
      identifier,
      name: airport.name,
      kind: "airport",
      source: "airports",
      otherMatches: 0,
      latitude: airport.lat,
      longitude: airport.lon,
    };
  }
  const matches = index.byIdentifier.get(identifier) ?? [];
  const match = nearest(matches, options);
  if (match) {
    const onAirway = await closerGraphPoint(identifier, match, options);
    if (onAirway) return { ...onAirway, otherMatches: matches.length };
    return {
      identifier,
      name: match.name,
      kind: match.kind,
      source: "waypoints",
      otherMatches: matches.length - 1,
      latitude: match.latitude,
      longitude: match.longitude,
    };
  }
  return matches.length > 0 ? null : graphPoint(identifier, options);
}

/** The copy of an ambiguous point nearest its neighbour; the point itself when it is unique. */
async function nearNeighbour(
  point: ResolvedPoint,
  neighbour: GeoPoint | null | undefined,
  options: Omit<ResolveOptions, "near">,
): Promise<ResolvedPoint> {
  if (point.otherMatches === 0 || !neighbour) return point;
  return (await resolvePoint(point.identifier, { ...options, near: neighbour })) ?? point;
}

const ambiguityNote = (point: ResolvedPoint): string =>
  `${point.identifier} exists at ${String(point.otherMatches + 1)} positions; used the one nearest the neighbouring point (${point.latitude.toFixed(3)}, ${point.longitude.toFixed(3)}).`;

/**
 * Resolves the points of a route. Each ambiguous identifier takes the copy nearest its neighbour:
 * the previous point, or the next one for the first point. Throws on an unknown identifier.
 */
export async function resolveRoute(
  identifiers: readonly string[],
  options: Omit<ResolveOptions, "near"> = {},
): Promise<{ points: ResolvedPoint[]; notes: string[] }> {
  const firstPass = await Promise.all(identifiers.map((id) => resolvePoint(id, options)));
  const unknown = identifiers.filter((_, index) => !firstPass[index]);
  if (unknown.length > 0) {
    throw new Error(
      `Unknown point${unknown.length > 1 ? "s" : ""} ${unknown.join(", ")}: not in the bundled airport, waypoint or airway data. Check the spelling with get_waypoint.`,
    );
  }
  const points: ResolvedPoint[] = [];
  for (const [index, initial] of firstPass.entries()) {
    if (initial)
      points.push(await nearNeighbour(initial, points[index - 1] ?? firstPass[index + 1], options));
  }
  const notes = points.filter((point) => point.otherMatches > 0).map(ambiguityNote);
  return { points, notes };
}
