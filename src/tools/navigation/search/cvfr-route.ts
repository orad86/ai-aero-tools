// A* over the published Israeli CVFR (domestic VFR) corridor graph (src/data/cvfr-graph-il.ts,
// built from the IAA reporting points and VFR route KML by scripts/build-cvfr-graph.ts).
//
// An edge costs its length along the corridor, or the great-circle distance between its ends when
// that is longer: 140 published edges come out slightly shorter (up to 3%) because the KML vertices
// sit up to 0.5 nm from the catalog positions. With that floor the great-circle heuristic is
// admissible and A* returns the shortest corridor path. An endpoint that is not a graph node (an airport, usually) is joined to
// one of its 6 nearest nodes within 25 nm; every pair of candidate anchors is tried and the
// shortest total (join + corridor + join) wins, so a published exit that gives a shorter route is
// preferred over the geometrically nearest point.

import { CVFR_GRAPH_IL } from "../../../data/cvfr-graph-il";
import { VFR_WAYPOINTS_IL_BY_ID } from "../../../data/vfr-waypoints-il";
import { distanceNm, type GeoPoint } from "../../../utils/geodesy";
import { MinHeap } from "../graph/min-heap";

const MAX_ANCHOR_NM = 25;
const ANCHOR_CANDIDATES = 6;

export interface CvfrEndpoint extends GeoPoint {
  identifier: string;
}

export interface CvfrPath {
  /** Graph nodes in order, anchors included. */
  nodes: CvfrEndpoint[];
  /** Length of each step between consecutive nodes: along the corridor, at least the straight line. */
  corridorNm: number[];
}

interface Anchor {
  node: CvfrEndpoint;
  joinNm: number;
}

function nodePosition(identifier: string): CvfrEndpoint | null {
  const point = VFR_WAYPOINTS_IL_BY_ID.get(identifier);
  return point ? { identifier, ...point.coordinates } : null;
}

/** The endpoint itself when it is a graph node, else its nearest graph nodes within 25 nm. */
function anchorsFor(endpoint: CvfrEndpoint): Anchor[] {
  const self = CVFR_GRAPH_IL.has(endpoint.identifier) ? nodePosition(endpoint.identifier) : null;
  if (self) return [{ node: self, joinNm: 0 }];
  const anchors: Anchor[] = [];
  for (const identifier of CVFR_GRAPH_IL.keys()) {
    const node = nodePosition(identifier);
    const joinNm = node ? distanceNm(endpoint, node) : Infinity;
    if (node && joinNm <= MAX_ANCHOR_NM) anchors.push({ node, joinNm });
  }
  return anchors.sort((first, second) => first.joinNm - second.joinNm).slice(0, ANCHOR_CANDIDATES);
}

/** Cost of the edge from → to: corridor length, never less than the straight line. */
function edgeLength(from: string, to: string): number {
  const corridor = CVFR_GRAPH_IL.get(from)?.find((edge) => edge.to === to)?.distNm ?? 0;
  const start = nodePosition(from);
  const end = nodePosition(to);
  return start && end ? Math.max(corridor, distanceNm(start, end)) : corridor;
}

function rebuild(cameFrom: Map<string, string>, goal: string): CvfrPath {
  const identifiers = [goal];
  for (let previous = cameFrom.get(goal); previous !== undefined; previous = cameFrom.get(previous))
    identifiers.unshift(previous);
  const nodes = identifiers.flatMap((identifier) => nodePosition(identifier) ?? []);
  const corridorNm = nodes
    .slice(1)
    .map((node, index) => edgeLength(nodes[index]?.identifier ?? "", node.identifier));
  return { nodes, corridorNm };
}

function aStar(start: CvfrEndpoint, goal: CvfrEndpoint): CvfrPath | null {
  const open = new MinHeap<{ id: string; flown: number; estimate: number }>(
    (first, second) => first.estimate - second.estimate,
  );
  const best = new Map<string, number>([[start.identifier, 0]]);
  const cameFrom = new Map<string, string>();
  const heuristic = (id: string) => {
    const node = nodePosition(id);
    return node ? distanceNm(node, goal) : Infinity;
  };
  open.push({ id: start.identifier, flown: 0, estimate: heuristic(start.identifier) });
  for (let visit = open.pop(); visit; visit = open.pop()) {
    if (visit.id === goal.identifier) return rebuild(cameFrom, goal.identifier);
    if (visit.flown > (best.get(visit.id) ?? Infinity)) continue;
    for (const edge of CVFR_GRAPH_IL.get(visit.id) ?? []) {
      const flown = visit.flown + edgeLength(visit.id, edge.to);
      if (flown >= (best.get(edge.to) ?? Infinity)) continue;
      best.set(edge.to, flown);
      cameFrom.set(edge.to, visit.id);
      open.push({ id: edge.to, flown, estimate: flown + heuristic(edge.to) });
    }
  }
  return null;
}

const total = (path: CvfrPath) => path.corridorNm.reduce((sum, value) => sum + value, 0);

/** Shortest corridor path between two endpoints (joins included), or null when there is none. */
export function findCvfrPath(
  from: CvfrEndpoint,
  to: CvfrEndpoint,
): { path: CvfrPath; joinFromNm: number; joinToNm: number } | null {
  let best: { path: CvfrPath; joinFromNm: number; joinToNm: number; length: number } | null = null;
  for (const start of anchorsFor(from)) {
    for (const end of anchorsFor(to)) {
      const path = aStar(start.node, end.node);
      const length = path ? start.joinNm + total(path) + end.joinNm : Infinity;
      if (path && (!best || length < best.length))
        best = { path, joinFromNm: start.joinNm, joinToNm: end.joinNm, length };
    }
  }
  return best;
}
