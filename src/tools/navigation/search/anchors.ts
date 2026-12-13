// Where a route joins the bundled airway graph. An endpoint that is not a graph fix (an airport,
// usually) joins one of the fixes near it by a direct leg. The graph is fragmented, so the nearest
// fix is not always useful: the two ends are anchored in a component they share, and when they share
// none (an ocean between them) each side is left at the fix of its own network nearest the other end.

import type { Edge } from "../../../data/airway-graph";
import { fixName, getAirwayGraph, nodesNamed } from "../../../data/loaders";
import {
  angleBetweenDeg,
  distanceNm,
  initialBearingDeg,
  type GeoPoint,
} from "../../../utils/geodesy";
import { componentOf, componentSize } from "../graph/components";

/** How far an endpoint may be from the graph fix it joins. */
export const ANCHOR_SEARCH_RADIUS_NM = 200;
/**
 * The graph is keyed by bare identifier (a second place of a name has the key "<name>~2"). An endpoint
 * is a graph node of its name only when they are this close; else it joins a nearby fix.
 */
const SAME_FIX_TOLERANCE_NM = 5;
/** Nearby fixes considered for each endpoint, by distance and again by the way on. */
const MAX_ANCHOR_CANDIDATES = 8;
/** Degrees of latitude beyond which no fix can be within the anchor radius (200 nm ≈ 3.3°). */
const ANCHOR_LATITUDE_WINDOW_DEG = 4;
/** Across a gap, how far the route may stray from the great circle, as a fraction of its length. */
const GAP_CORRIDOR_FRACTION = 0.05;

export interface RouteEndpoint extends GeoPoint {
  /** The name shown. */
  identifier: string;
  /** Its graph key, when it is a graph fix and the key is not the name ("<name>~2"). */
  node?: string;
}

/** The graph key of an endpoint. */
export const nodeOf = (endpoint: RouteEndpoint): string => endpoint.node ?? endpoint.identifier;

export interface AirwayFilters {
  /** Leave out segments whose published upper limit is below, or minimum altitude above, this altitude. */
  cruiseAltitudeFt?: number;
  /** Only these airway types (segments of unknown type are kept). */
  airwayTypes?: readonly string[];
  /** Airspace to keep out of: segments and join legs that cross it are left out. */
  avoid?: { crosses: (from: GeoPoint, to: GeoPoint) => boolean };
}

export function edgeAllowed(edge: Edge, filters: AirwayFilters): boolean {
  const altitudeFt = filters.cruiseAltitudeFt;
  if (altitudeFt !== undefined) {
    if (edge.maxFL !== undefined && altitudeFt > edge.maxFL * 100) return false;
    if (edge.minFL !== undefined && altitudeFt < edge.minFL * 100) return false;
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

/** The graph fix with key `node`, under its name. */
export function graphEndpoint(node: string): RouteEndpoint | null {
  const position = getAirwayGraph().coords[node];
  if (!position) return null;
  const identifier = fixName(node);
  return {
    identifier,
    ...(identifier === node ? {} : { node }),
    latitude: position[0],
    longitude: position[1],
  };
}

const hasUsableEdges = (fix: string, filters: AirwayFilters): boolean =>
  (getAirwayGraph().edges[fix] ?? []).some((edge) => edgeAllowed(edge, filters));

/** The airway name of the North American Routes' domestic direct legs. */
const DIRECT = "DCT";

/**
 * True for an oceanic boundary point: a fix linked only by North American Routes and their direct
 * legs. Where no route to it is published, a flight is cleared to it direct from the coast.
 */
function oceanicPoint(fix: string): boolean {
  const edges = getAirwayGraph().edges[fix] ?? [];
  return edges.length > 0 && edges.every((edge) => edge.type === "nar" || edge.awy === DIRECT);
}

/** A direct join leg is needed unless the endpoint is its anchor. */
export const joins = (endpoint: RouteEndpoint, anchor: RouteEndpoint): boolean =>
  endpoint.identifier !== anchor.identifier || distanceNm(endpoint, anchor) > SAME_FIX_TOLERANCE_NM;

interface NearbyFix {
  fix: RouteEndpoint;
  distance: number;
  /** distance × (1 + deflection from the way on / 90°): low for a fix that leads on. */
  score: number;
}

/** Graph fixes with usable segments within the anchor radius of `point`. */
function nearbyFixes(point: RouteEndpoint, filters: AirwayFilters, toward?: GeoPoint): NearbyFix[] {
  const heading = toward ? initialBearingDeg(point, toward) : null;
  const near: NearbyFix[] = [];
  for (const [node, [latitude, longitude]] of Object.entries(getAirwayGraph().coords)) {
    if (Math.abs(latitude - point.latitude) > ANCHOR_LATITUDE_WINDOW_DEG) continue;
    const distance = distanceNm(point, { latitude, longitude });
    if (distance >= ANCHOR_SEARCH_RADIUS_NM || !hasUsableEdges(node, filters)) continue;
    const fix = graphEndpoint(node);
    if (!fix || filters.avoid?.crosses(point, fix)) continue;
    const deflection =
      heading === null ? 0 : angleBetweenDeg(initialBearingDeg(point, fix), heading);
    near.push({ fix, distance, score: distance * (1 + deflection / 90) });
  }
  return near;
}

/**
 * The fixes an endpoint may join: itself when it is on the graph here; else the nearest few and the
 * few that lead best toward `toward` (a coastal fix ahead, rather than one behind the airport). An
 * oceanic boundary point (oceanicPoint) is itself one candidate among the others.
 */
export function anchorCandidates(
  point: RouteEndpoint,
  filters: AirwayFilters,
  toward?: GeoPoint,
): RouteEndpoint[] {
  const self = nodesNamed(point.identifier)
    .map(graphEndpoint)
    .find((fix) => fix !== null && distanceNm(fix, point) <= SAME_FIX_TOLERANCE_NM);
  const usable = self && hasUsableEdges(nodeOf(self), filters) ? self : null;
  if (usable && !oceanicPoint(nodeOf(usable))) return [usable];
  const near = nearbyFixes(point, filters, toward).filter(
    ({ fix }) => !usable || nodeOf(fix) !== nodeOf(usable),
  );
  const best = (key: "distance" | "score") =>
    [...near].sort((first, second) => first[key] - second[key]).slice(0, MAX_ANCHOR_CANDIDATES);
  const others = [...new Set([...best("distance"), ...best("score")].map(({ fix }) => fix))];
  return usable ? [usable, ...others] : others;
}

export interface AnchorPair {
  start: RouteEndpoint;
  end: RouteEndpoint;
}

/** Anchor pairs whose airway routes are compared: the cheapest by great circle. */
const MAX_TRIED_PAIRS = 8;

/**
 * Pairs of candidates in one component, cheapest first by lead-in + great circle + lead-out, at most
 * MAX_TRIED_PAIRS. The router searches each and keeps the shortest route: the great circle cannot
 * tell which anchor's airways lead on and which double back.
 */
export function sharedAnchors(
  ends: { from: RouteEndpoint; to: RouteEndpoint },
  candidates: { from: RouteEndpoint[]; to: RouteEndpoint[] },
): AnchorPair[] {
  const pairs: { pair: AnchorPair; cost: number }[] = [];
  for (const start of candidates.from) {
    const component = componentOf(nodeOf(start));
    for (const end of candidates.to) {
      if (componentOf(nodeOf(end)) !== component) continue;
      const cost = distanceNm(ends.from, start) + distanceNm(start, end) + distanceNm(end, ends.to);
      pairs.push({ pair: { start, end }, cost });
    }
  }
  pairs.sort((first, second) => first.cost - second.cost);
  return pairs.slice(0, MAX_TRIED_PAIRS).map(({ pair }) => pair);
}

/** The candidate in the largest component (the nearest one among equals), or null. */
export function bestConnected(candidates: readonly RouteEndpoint[]): RouteEndpoint | null {
  let best: RouteEndpoint | null = null;
  for (const candidate of candidates) {
    if (!best || componentSize(nodeOf(candidate)) > componentSize(nodeOf(best))) best = candidate;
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
  const component = componentOf(nodeOf(anchor));
  const limit = distanceNm(ends.from, ends.to) * (1 + GAP_CORRIDOR_FRACTION);
  let best = anchor;
  let bestRemaining = distanceNm(anchor, ends.to);
  for (const [node, [latitude, longitude]] of Object.entries(getAirwayGraph().coords)) {
    const position = { latitude, longitude };
    const remaining = distanceNm(position, ends.to);
    if (remaining >= bestRemaining || distanceNm(ends.from, position) + remaining > limit) continue;
    const fix = componentOf(node) === component ? graphEndpoint(node) : null;
    if (fix) [best, bestRemaining] = [fix, remaining];
  }
  return best;
}
