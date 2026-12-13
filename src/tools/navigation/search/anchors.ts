// Where a route joins the bundled airway graph. An endpoint that is not a graph fix (an airport,
// usually) joins one of the fixes near it by a direct leg. The graph is fragmented, so the nearest
// fix is not always useful: the two ends are anchored in a component they share, and when they share
// none (an ocean between them) each side is left at the fix of its own network nearest the other end.

import type { Edge } from "../../../data/airway-graph";
import { getAirwayGraph } from "../../../data/loaders";
import { distanceNm, type GeoPoint } from "../../../utils/geodesy";
import { componentOf, componentSize } from "../graph/components";

/** How far an endpoint may be from the graph fix it joins. */
export const ANCHOR_SEARCH_RADIUS_NM = 200;
/**
 * The graph is keyed by bare identifier, so a same-named fix elsewhere in the world shares its node.
 * An endpoint is the graph node itself only when they are this close; else it joins a nearby fix.
 */
const SAME_FIX_TOLERANCE_NM = 5;
/** Nearby fixes considered for each endpoint. */
const MAX_ANCHOR_CANDIDATES = 8;
/** Degrees of latitude beyond which no fix can be within the anchor radius (200 nm ≈ 3.3°). */
const ANCHOR_LATITUDE_WINDOW_DEG = 4;
/** Across a gap, how far the route may stray from the great circle, as a fraction of its length. */
const GAP_CORRIDOR_FRACTION = 0.05;

export interface RouteEndpoint extends GeoPoint {
  identifier: string;
}

export interface AirwayFilters {
  /** Leave out segments whose published upper limit is below this altitude. */
  cruiseAltitudeFt?: number;
  /** Only these airway types (segments of unknown type are kept). */
  airwayTypes?: readonly string[];
  /** Airspace to keep out of: segments and join legs that cross it are left out. */
  avoid?: { crosses: (from: GeoPoint, to: GeoPoint) => boolean };
}

export function edgeAllowed(edge: Edge, filters: AirwayFilters): boolean {
  if (filters.cruiseAltitudeFt !== undefined && edge.maxFL !== undefined) {
    if (filters.cruiseAltitudeFt > edge.maxFL * 100) return false;
  }
  const types = filters.airwayTypes;
  return !types || types.length === 0 || edge.type === undefined || types.includes(edge.type);
}

/** edgeAllowed, and the segment from `from` stays out of the avoided airspace. */
export function legAllowed(from: string, edge: Edge, filters: AirwayFilters): boolean {
  if (!edgeAllowed(edge, filters)) return false;
  if (!filters.avoid) return true;
  const { coords } = getAirwayGraph();
  const start = coords[from];
  const end = coords[edge.to];
  if (!start || !end) return false;
  return !filters.avoid.crosses(
    { latitude: start[0], longitude: start[1] },
    { latitude: end[0], longitude: end[1] },
  );
}

export function graphEndpoint(identifier: string): RouteEndpoint | null {
  const position = getAirwayGraph().coords[identifier];
  return position ? { identifier, latitude: position[0], longitude: position[1] } : null;
}

const hasUsableEdges = (fix: string, filters: AirwayFilters): boolean =>
  (getAirwayGraph().edges[fix] ?? []).some((edge) => edgeAllowed(edge, filters));

/** A direct join leg is needed unless the endpoint is its anchor. */
export const joins = (endpoint: RouteEndpoint, anchor: RouteEndpoint): boolean =>
  endpoint.identifier !== anchor.identifier || distanceNm(endpoint, anchor) > SAME_FIX_TOLERANCE_NM;

/** The fixes an endpoint may join, nearest first: itself when it is on the graph here. */
export function anchorCandidates(point: RouteEndpoint, filters: AirwayFilters): RouteEndpoint[] {
  const self = graphEndpoint(point.identifier);
  const isHere = self !== null && distanceNm(self, point) <= SAME_FIX_TOLERANCE_NM;
  if (isHere && hasUsableEdges(point.identifier, filters)) return [self];
  const near: { fix: RouteEndpoint; distance: number }[] = [];
  for (const [identifier, [latitude, longitude]] of Object.entries(getAirwayGraph().coords)) {
    if (Math.abs(latitude - point.latitude) > ANCHOR_LATITUDE_WINDOW_DEG) continue;
    const distance = distanceNm(point, { latitude, longitude });
    const fix = { identifier, latitude, longitude };
    if (distance >= ANCHOR_SEARCH_RADIUS_NM || !hasUsableEdges(identifier, filters)) continue;
    if (filters.avoid?.crosses(point, fix)) continue;
    near.push({ fix, distance });
  }
  near.sort((first, second) => first.distance - second.distance);
  return near.slice(0, MAX_ANCHOR_CANDIDATES).map(({ fix }) => fix);
}

export interface AnchorPair {
  start: RouteEndpoint;
  end: RouteEndpoint;
}

/** The pair of candidates in one component with the shortest lead-in + great circle + lead-out. */
export function sharedAnchors(
  ends: { from: RouteEndpoint; to: RouteEndpoint },
  candidates: { from: RouteEndpoint[]; to: RouteEndpoint[] },
): AnchorPair | null {
  let best: AnchorPair | null = null;
  let bestCost = Infinity;
  for (const start of candidates.from) {
    const component = componentOf(start.identifier);
    for (const end of candidates.to) {
      if (componentOf(end.identifier) !== component) continue;
      const cost = distanceNm(ends.from, start) + distanceNm(start, end) + distanceNm(end, ends.to);
      if (cost < bestCost) [best, bestCost] = [{ start, end }, cost];
    }
  }
  return best;
}

/** The candidate in the largest component (the nearest one among equals), or null. */
export function bestConnected(candidates: readonly RouteEndpoint[]): RouteEndpoint | null {
  let best: RouteEndpoint | null = null;
  for (const candidate of candidates) {
    if (!best || componentSize(candidate.identifier) > componentSize(best.identifier))
      best = candidate;
  }
  return best;
}

/**
 * Where a route leaves the network of `anchor` toward `ends.to`: the fix of that component nearest
 * `ends.to` that keeps within the corridor around the great circle from `ends.from`. The anchor itself
 * when no fix of its component is in the corridor.
 */
export function coastFix(
  anchor: RouteEndpoint,
  ends: { from: GeoPoint; to: GeoPoint },
): RouteEndpoint {
  const component = componentOf(anchor.identifier);
  const limit = distanceNm(ends.from, ends.to) * (1 + GAP_CORRIDOR_FRACTION);
  let best = anchor;
  let bestRemaining = distanceNm(anchor, ends.to);
  for (const [identifier, [latitude, longitude]] of Object.entries(getAirwayGraph().coords)) {
    const fix = { identifier, latitude, longitude };
    const remaining = distanceNm(fix, ends.to);
    if (remaining >= bestRemaining || distanceNm(ends.from, fix) + remaining > limit) continue;
    if (componentOf(identifier) === component) [best, bestRemaining] = [fix, remaining];
  }
  return best;
}
