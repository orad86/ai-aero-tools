// Airway routing: A* over the bundled airway graph (src/data/airway-graph.ts).
//
// f = g + h, with g the airway distance flown so far and h the great-circle distance to the end
// fix. Edge distances are great-circle distances between the fixes, so h never overestimates and
// A* returns the shortest path in the graph (Hart, Nilsson & Raphael 1968).
// An endpoint that is not on the graph (an airport, usually) is joined to the nearest graph fix
// within 200 nm by a direct leg.

import type { Edge } from "../../../data/airway-graph";
import { getAirwayGraph, loadAirwayGraph } from "../../../data/loaders";
import { distanceNm, type GeoPoint } from "../../../utils/geodesy";
import { MinHeap } from "../graph/min-heap";

/** How far an endpoint may be from the graph fix it joins. */
export const ANCHOR_SEARCH_RADIUS_NM = 200;
/**
 * The graph is keyed by bare identifier, so a same-named fix elsewhere in the world shares its node.
 * An endpoint is the graph node itself only when they are this close; else it joins the nearest fix.
 */
const SAME_FIX_TOLERANCE_NM = 5;
/** Bound on A* expansions, so a pathological query cannot run away. */
const MAX_EXPANSIONS = 500_000;

export interface RouteEndpoint extends GeoPoint {
  identifier: string;
}

export interface RouteLeg {
  from: RouteEndpoint;
  to: RouteEndpoint;
  /** Airway flown, or null for a direct leg. */
  airway: string | null;
}

export interface AirwayFilters {
  /** Leave out segments whose published upper limit is below this altitude. */
  cruiseAltitudeFt?: number;
  /** Only these airway types (segments of unknown type are kept). */
  airwayTypes?: readonly string[];
}

export interface AirwayRouteResult {
  legs: RouteLeg[];
  notes: string[];
}

function edgeAllowed(edge: Edge, filters: AirwayFilters): boolean {
  if (filters.cruiseAltitudeFt !== undefined && edge.maxFL !== undefined) {
    if (filters.cruiseAltitudeFt > edge.maxFL * 100) return false;
  }
  const types = filters.airwayTypes;
  return !types || types.length === 0 || edge.type === undefined || types.includes(edge.type);
}

function graphEndpoint(identifier: string): RouteEndpoint | null {
  const position = getAirwayGraph().coords[identifier];
  return position ? { identifier, latitude: position[0], longitude: position[1] } : null;
}

const hasUsableEdges = (fix: string, filters: AirwayFilters): boolean =>
  (getAirwayGraph().edges[fix] ?? []).some((edge) => edgeAllowed(edge, filters));

/** The graph fix an endpoint joins: itself when it is on the graph here, else the nearest usable fix. */
function anchorFor(point: RouteEndpoint, filters: AirwayFilters): RouteEndpoint | null {
  const self = graphEndpoint(point.identifier);
  const isHere = self !== null && distanceNm(self, point) <= SAME_FIX_TOLERANCE_NM;
  if (isHere && hasUsableEdges(point.identifier, filters)) return self;
  let best: RouteEndpoint | null = null;
  let bestDistance = ANCHOR_SEARCH_RADIUS_NM;
  for (const [identifier, [latitude, longitude]] of Object.entries(getAirwayGraph().coords)) {
    if (Math.abs(latitude - point.latitude) > 4) continue;
    const distance = distanceNm(point, { latitude, longitude });
    if (distance < bestDistance && hasUsableEdges(identifier, filters)) {
      best = { identifier, latitude, longitude };
      bestDistance = distance;
    }
  }
  return best;
}

interface Visit {
  node: string;
  estimate: number;
}

function reconstruct(cameFrom: Map<string, { from: string; edge: Edge }>, end: string): RouteLeg[] {
  const legs: RouteLeg[] = [];
  let cursor = end;
  for (let link = cameFrom.get(cursor); link; link = cameFrom.get(cursor)) {
    const from = graphEndpoint(link.from);
    const to = graphEndpoint(cursor);
    if (from && to) legs.unshift({ from, to, airway: link.edge.awy });
    cursor = link.from;
  }
  return legs;
}

interface SearchState {
  open: MinHeap<Visit>;
  flown: Map<string, number>;
  cameFrom: Map<string, { from: string; edge: Edge }>;
  closed: Set<string>;
  remaining: (node: string) => number;
}

/** Push every neighbour of `node` reached more cheaply than before. */
function expand(state: SearchState, node: string, filters: AirwayFilters): void {
  const soFar = state.flown.get(node) ?? 0;
  for (const edge of getAirwayGraph().edges[node] ?? []) {
    const total = soFar + edge.dist;
    const improves = total < (state.flown.get(edge.to) ?? Infinity);
    if (state.closed.has(edge.to) || !improves || !edgeAllowed(edge, filters)) continue;
    state.flown.set(edge.to, total);
    state.cameFrom.set(edge.to, { from: node, edge });
    state.open.push({ node: edge.to, estimate: total + state.remaining(edge.to) });
  }
}

/** Shortest airway path between two graph fixes, or null when the filters leave none. */
function aStar(
  start: RouteEndpoint,
  end: RouteEndpoint,
  filters: AirwayFilters,
): RouteLeg[] | null {
  if (start.identifier === end.identifier) return [];
  const state: SearchState = {
    open: new MinHeap<Visit>((first, second) => first.estimate - second.estimate),
    flown: new Map([[start.identifier, 0]]),
    cameFrom: new Map(),
    closed: new Set(),
    remaining: (node) => {
      const position = graphEndpoint(node);
      return position ? distanceNm(position, end) : Infinity;
    },
  };
  state.open.push({ node: start.identifier, estimate: state.remaining(start.identifier) });
  for (let visit = state.open.pop(); visit; visit = state.open.pop()) {
    if (visit.node === end.identifier) return reconstruct(state.cameFrom, end.identifier);
    if (state.closed.has(visit.node) || state.closed.size >= MAX_EXPANSIONS) continue;
    state.closed.add(visit.node);
    expand(state, visit.node, filters);
  }
  return null;
}

type Attempt = { start: RouteEndpoint; end: RouteEndpoint; path: RouteLeg[] } | { reason: string };

/** Anchors both endpoints and searches between them under `filters`. */
function attempt(from: RouteEndpoint, to: RouteEndpoint, filters: AirwayFilters): Attempt {
  const start = anchorFor(from, filters);
  const end = anchorFor(to, filters);
  if (!start || !end) {
    const missing = start ? to.identifier : from.identifier;
    return {
      reason: `No airway fix within ${String(ANCHOR_SEARCH_RADIUS_NM)} nm of ${missing}: outside the bundled graph's coverage.`,
    };
  }
  const path = aStar(start, end, filters);
  return path
    ? { start, end, path }
    : {
        reason: `The bundled graph has no airway path from ${start.identifier} to ${end.identifier}.`,
      };
}

/** A direct join leg unless the endpoint is its anchor. */
const joins = (endpoint: RouteEndpoint, anchor: RouteEndpoint): boolean =>
  endpoint.identifier !== anchor.identifier || distanceNm(endpoint, anchor) > SAME_FIX_TOLERANCE_NM;

/**
 * Airway route from `from` to `to`, with direct legs joining endpoints that are not on the graph.
 * When the altitude filter leaves no route, the search is repeated without it and a note says so.
 * Returns null legs (with the reason in `notes`) when the graph cannot connect them.
 */
export async function findAirwayRoute(
  from: RouteEndpoint,
  to: RouteEndpoint,
  filters: AirwayFilters = {},
): Promise<AirwayRouteResult | { legs: null; notes: string[] }> {
  await loadAirwayGraph();
  const notes: string[] = [];
  let found = attempt(from, to, filters);
  if ("reason" in found && filters.cruiseAltitudeFt !== undefined) {
    const relaxed = attempt(from, to, { ...filters, cruiseAltitudeFt: undefined });
    if (!("reason" in relaxed)) {
      notes.push(
        `No route from ${from.identifier} to ${to.identifier} keeps within the published upper limits at ${String(filters.cruiseAltitudeFt)} ft; this leg ignores them. Check each airway's limits.`,
      );
    }
    found = relaxed;
  }
  if ("reason" in found) return { legs: null, notes: [...notes, found.reason] };
  const legs: RouteLeg[] = [];
  if (joins(from, found.start)) legs.push({ from, to: found.start, airway: null });
  legs.push(...found.path);
  if (joins(to, found.end)) legs.push({ from: found.end, to, airway: null });
  return { legs, notes };
}
