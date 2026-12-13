// Airway routing: A* over the bundled airway graph (src/data/airway-graph.ts).
//
// f = g + h, with g the airway distance flown so far and h the great-circle distance to the end
// fix. Edge distances are great-circle distances between the fixes, so h never overestimates and
// A* returns the shortest path in the graph (Hart, Nilsson & Raphael 1968).
// Endpoints join the graph at fixes near them (search/anchors.ts). When no airway connects the two
// sides (an ocean between them), each side is flown on its own airways as far as it helps and the
// gap is flown direct.

import type { Edge } from "../../../data/airway-graph";
import { loadAirwayGraph, getAirwayGraph } from "../../../data/loaders";
import { distanceNm } from "../../../utils/geodesy";
import { MinHeap } from "../graph/min-heap";
import {
  ANCHOR_SEARCH_RADIUS_NM,
  anchorCandidates,
  bestConnected,
  coastFix,
  legAllowed,
  graphEndpoint,
  nodeOf,
  joins,
  sharedAnchors,
  type AirwayFilters,
  type AnchorPair,
  type RouteEndpoint,
} from "./anchors";

export { ANCHOR_SEARCH_RADIUS_NM, type AirwayFilters, type RouteEndpoint } from "./anchors";

/** Bound on A* expansions, so a pathological query cannot run away. */
const MAX_EXPANSIONS = 500_000;
/**
 * An airway route this much longer than the great circle gets a note: where the snapshot is
 * incomplete (the US, notably), the shortest path left in the graph can be a long detour.
 */
const DETOUR_NOTE_RATIO = 1.25;

export interface RouteLeg {
  from: RouteEndpoint;
  to: RouteEndpoint;
  /** Airway flown, or null for a direct leg. */
  airway: string | null;
  /** A direct leg of UK or Irish free-route airspace (airway "DCT"). */
  isFreeRoute?: boolean;
}

export interface AirwayRouteResult {
  legs: RouteLeg[];
  /** True when part of the route is flown direct because no airway connects the two sides. */
  hasDirectGap: boolean;
  notes: string[];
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
    const freeRoute = link.edge.type === "fra" ? { isFreeRoute: true } : {};
    if (from && to) legs.unshift({ from, to, airway: link.edge.awy, ...freeRoute });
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
    if (state.closed.has(edge.to) || !improves || !legAllowed(node, edge, filters)) continue;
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
  const [first, last] = [nodeOf(start), nodeOf(end)];
  if (first === last) return [];
  const state: SearchState = {
    open: new MinHeap<Visit>((one, other) => one.estimate - other.estimate),
    flown: new Map([[first, 0]]),
    cameFrom: new Map(),
    closed: new Set(),
    remaining: (node) => {
      const position = graphEndpoint(node);
      return position ? distanceNm(position, end) : Infinity;
    },
  };
  state.open.push({ node: first, estimate: state.remaining(first) });
  for (let visit = state.open.pop(); visit; visit = state.open.pop()) {
    if (visit.node === last) return reconstruct(state.cameFrom, last);
    if (state.closed.has(visit.node) || state.closed.size >= MAX_EXPANSIONS) continue;
    state.closed.add(visit.node);
    expand(state, visit.node, filters);
  }
  return null;
}

type Attempt = AirwayRouteResult | { reason: string };

interface Ends {
  from: RouteEndpoint;
  to: RouteEndpoint;
}

/** Join leg, airway path and join leg between two anchors. */
function joined(ends: Ends, anchors: AnchorPair, path: RouteLeg[]): RouteLeg[] {
  const legs: RouteLeg[] = [];
  if (joins(ends.from, anchors.start))
    legs.push({ from: ends.from, to: anchors.start, airway: null });
  legs.push(...path);
  if (joins(ends.to, anchors.end)) legs.push({ from: anchors.end, to: ends.to, airway: null });
  return legs;
}

/**
 * Airways from `anchor` to the fix of its network nearest the far end; [] when there is no anchor.
 * A given point that is itself a graph fix (an oceanic entry point, say) stays where the gap ends.
 */
function sidePath(
  anchor: RouteEndpoint | null,
  toward: { from: RouteEndpoint; to: RouteEndpoint },
  filters: AirwayFilters,
): { edge: RouteEndpoint; path: RouteLeg[] | null } {
  if (!anchor) return { edge: toward.from, path: [] };
  const edge = joins(toward.from, anchor) ? coastFix(anchor, toward) : anchor;
  return { edge, path: aStar(anchor, edge, filters) };
}

const reversed = (path: readonly RouteLeg[]): RouteLeg[] =>
  [...path].reverse().map((leg) => ({ ...leg, from: leg.to, to: leg.from }));

interface GapSides {
  start: RouteEndpoint | null;
  end: RouteEndpoint | null;
  out: { edge: RouteEndpoint; path: RouteLeg[] };
  back: { edge: RouteEndpoint; path: RouteLeg[] };
}

/** Join, airways out, direct across, airways in, join. */
function gapLegs(ends: Ends, sides: GapSides): RouteLeg[] {
  const { start, end, out, back } = sides;
  const legs: RouteLeg[] = [];
  if (start && joins(ends.from, start)) legs.push({ from: ends.from, to: start, airway: null });
  legs.push(...out.path, { from: out.edge, to: back.edge, airway: null }, ...reversed(back.path));
  if (end && joins(ends.to, end)) legs.push({ from: end, to: ends.to, airway: null });
  return legs;
}

const gapNote = (ends: Ends, sides: GapSides): string =>
  `No airway connects ${ends.from.identifier} and ${ends.to.identifier} in the bundled graph: ${sides.out.edge.identifier} to ${sides.back.edge.identifier} is flown direct.`;

/** No component holds both ends: airways on each side, direct across the gap between them. */
function acrossGap(
  ends: Ends,
  candidates: { from: RouteEndpoint[]; to: RouteEndpoint[] },
  filters: AirwayFilters,
): Attempt {
  const start = bestConnected(candidates.from);
  const end = bestConnected(candidates.to);
  if (!start && !end)
    return {
      reason: `No airway fix within ${String(ANCHOR_SEARCH_RADIUS_NM)} nm of either end: outside the bundled graph's coverage.`,
    };
  const out = sidePath(start, ends, filters);
  const back = sidePath(end, { from: ends.to, to: ends.from }, filters);
  if (!out.path || !back.path)
    return { reason: `The bundled graph has no airway path toward ${ends.to.identifier}.` };
  const sides = { start, end, out: { ...out, path: out.path }, back: { ...back, path: back.path } };
  return { legs: gapLegs(ends, sides), hasDirectGap: true, notes: [gapNote(ends, sides)] };
}

const routeLength = (legs: readonly RouteLeg[]): number =>
  legs.reduce((total, leg) => total + distanceNm(leg.from, leg.to), 0);

/** The shortest route over the anchor pairs, joins included; null when no pair has a path. */
function shortestOver(ends: Ends, pairs: AnchorPair[], filters: AirwayFilters): RouteLeg[] | null {
  let best: RouteLeg[] | null = null;
  for (const anchors of pairs) {
    const path = aStar(anchors.start, anchors.end, filters);
    const legs = path ? joined(ends, anchors, path) : null;
    if (legs && (!best || routeLength(legs) < routeLength(best))) best = legs;
  }
  return best;
}

/** Anchors both endpoints and searches between them under `filters`. */
function attempt(ends: Ends, filters: AirwayFilters): Attempt {
  const candidates = {
    from: anchorCandidates(ends.from, filters, ends.to),
    to: anchorCandidates(ends.to, filters, ends.from),
  };
  const pairs = sharedAnchors(ends, candidates);
  const [first] = pairs;
  if (!first) return acrossGap(ends, candidates, filters);
  const legs = shortestOver(ends, pairs, filters);
  return legs
    ? { legs, hasDirectGap: false, notes: [] }
    : {
        reason: `The bundled graph has no airway path from ${first.start.identifier} to ${first.end.identifier}.`,
      };
}

/**
 * Airway route from `from` to `to`, with direct legs joining endpoints that are not on the graph and
 * crossing gaps no airway spans. When the altitude filter leaves no route, the search is repeated
 * without it and a note says so. Returns null legs (with the reason in `notes`) when it finds none.
 */
export async function findAirwayRoute(
  from: RouteEndpoint,
  to: RouteEndpoint,
  filters: AirwayFilters = {},
): Promise<AirwayRouteResult | { legs: null; notes: string[] }> {
  await loadAirwayGraph();
  const ends = { from, to };
  let found = attempt(ends, filters);
  if ("reason" in found && filters.cruiseAltitudeFt !== undefined) {
    const relaxed = attempt(ends, { ...filters, cruiseAltitudeFt: undefined });
    if ("reason" in relaxed) return { legs: null, notes: [relaxed.reason] };
    found = {
      ...relaxed,
      notes: [
        `No route from ${from.identifier} to ${to.identifier} keeps within the published altitude limits at ${String(filters.cruiseAltitudeFt)} ft; this leg ignores them. Check each airway's limits.`,
        ...relaxed.notes,
      ],
    };
  }
  return "reason" in found ? { legs: null, notes: [found.reason] } : withDetourNote(ends, found);
}

/** Adds a note when the route is much longer than the great circle between its ends. */
function withDetourNote(ends: Ends, found: AirwayRouteResult): AirwayRouteResult {
  const direct = distanceNm(ends.from, ends.to);
  const flown = found.legs.reduce((sum, leg) => sum + distanceNm(leg.from, leg.to), 0);
  if (direct === 0 || flown <= direct * DETOUR_NOTE_RATIO) return found;
  const percent = Math.round((flown / direct - 1) * 100);
  const note = `The airway route from ${ends.from.identifier} to ${ends.to.identifier} is ${String(percent)}% longer than the great circle: the bundled graph is incomplete here. Check it against current charts, or give intermediate waypoints.`;
  return { ...found, notes: [...found.notes, note] };
}
