// Airway lookups answered from the bundled airway graph (src/data/airway-graph.ts).
// The graph is a frozen snapshot (see DATASETS.airwayGraph); its source, airac.net,
// is discontinued. It has fixes and airways worldwide, but is most complete for ICAO regions L*
// (Europe), O* (Middle East) and H* (North Africa); elsewhere airways can be missing or disconnected.
// The supplement (src/data/airway-supplement.json) adds the US airways with their minimum and maximum
// altitudes, and the North American Routes (one-way; their domestic direct legs, "DCT", are not
// airways and are left out here). A second place of a name has the key "<name>~2", shown as <name>.
// Callers must await loadAirwayGraph() (src/data/loaders.ts) before using these functions.

import type { Edge } from "../../../data/airway-graph";
import { fixName, getAirwayGraph, nodesNamed } from "../../../data/loaders";
import {
  angleBetweenDeg,
  distanceNm,
  initialBearingDeg,
  type GeoPoint,
} from "../../../utils/geodesy";

export interface AirwayFix {
  sequence: number;
  identifier: string;
  latitude: number | null;
  longitude: number | null;
  /** Distance from the previous fix in this section; null for the first. */
  distanceFromPreviousNm: number | null;
  /** Upper limit of the segment from the previous fix, feet; null when not published. */
  maximumAltitudeFt: number | null;
}

export interface BundledAirway {
  identifier: string;
  /** jet, victor, tango, rnav, nar (North American Route) or other, as the source classified it. */
  airwayType: string | null;
  /** Ordered fixes, longest section first. Airways with gaps have several sections. */
  sections: AirwayFix[][];
  fixCount: number;
}

export interface AirwaySummary {
  identifier: string;
  airwayType: string | null;
  /** Highest upper limit of the segments at the fix, feet; null when none is published. */
  maximumAltitudeFt: number | null;
  fixCount: number;
}

interface Link {
  to: string;
  edge: Edge;
}

/** Flight level (hundreds of feet) to feet, or null when not published. */
const flightLevelToFeet = (flightLevel: number | undefined): number | null =>
  flightLevel === undefined ? null : flightLevel * 100;

/** Position of a fix in the bundled graph, or null if the graph does not know it. */
export function coordinatesOf(identifier: string): GeoPoint | null {
  const position = getAirwayGraph().coords[identifier];
  return position ? { latitude: position[0], longitude: position[1] } : null;
}

/** The airway name of the supplement's direct legs. */
const DIRECT = "DCT";

// Built once on first use: airway identifier → undirected links between its fixes (graph keys).
let airwayLinks: Map<string, Map<string, Link[]>> | null = null;

function getAirwayLinks(): Map<string, Map<string, Link[]>> {
  if (airwayLinks) return airwayLinks;
  const built = new Map<string, Map<string, Link[]>>();
  for (const [from, edges] of Object.entries(getAirwayGraph().edges)) {
    for (const edge of edges) {
      if (edge.awy === DIRECT) continue;
      const links = built.get(edge.awy) ?? new Map<string, Link[]>();
      built.set(edge.awy, links);
      addLink(links, from, { to: edge.to, edge });
      addLink(links, edge.to, { to: from, edge });
    }
  }
  airwayLinks = built;
  return built;
}

function addLink(links: Map<string, Link[]>, from: string, link: Link): void {
  const existing = links.get(from) ?? [];
  if (!existing.some((known) => known.to === link.to)) existing.push(link);
  links.set(from, existing);
}

function fixAt(node: string, sequence: number, arrivedBy: Edge | undefined): AirwayFix {
  const position = coordinatesOf(node);
  return {
    sequence,
    identifier: fixName(node),
    latitude: position?.latitude ?? null,
    longitude: position?.longitude ?? null,
    distanceFromPreviousNm: arrivedBy ? arrivedBy.dist : null,
    maximumAltitudeFt: flightLevelToFeet(arrivedBy?.maxFL),
  };
}

/** Walk one connected chain of fixes, starting at `start`. */
function walkSection(start: string, links: Map<string, Link[]>, visited: Set<string>): AirwayFix[] {
  const section: AirwayFix[] = [];
  let current: string | undefined = start;
  let arrivedBy: Edge | undefined;
  while (current !== undefined) {
    visited.add(current);
    section.push(fixAt(current, section.length + 1, arrivedBy));
    const next: Link | undefined = (links.get(current) ?? []).find((link) => !visited.has(link.to));
    current = next?.to;
    arrivedBy = next?.edge;
  }
  return section;
}

/** Ordered fixes of an airway from the bundled graph, or null if it is not covered. */
export function getBundledAirway(identifier: string): BundledAirway | null {
  const id = identifier.toUpperCase();
  const links = getAirwayLinks().get(id);
  if (!links) return null;
  // Start each section at an end of the chain (a fix with one neighbour).
  const ends = [...links.keys()].filter((fix) => links.get(fix)?.length === 1);
  const visited = new Set<string>();
  const sections: AirwayFix[][] = [];
  for (const start of [...ends, ...links.keys()]) {
    if (!visited.has(start)) sections.push(walkSection(start, links, visited));
  }
  sections.sort((first, second) => second.length - first.length);
  const firstEdge = [...links.values()][0]?.[0]?.edge;
  return { identifier: id, airwayType: firstEdge?.type ?? null, sections, fixCount: links.size };
}

/** Airways in the bundled graph that pass through `fix`, by identifier. */
export function findBundledAirwaysByFix(fix: string): AirwaySummary[] {
  const id = fix.toUpperCase();
  const summaries: AirwaySummary[] = [];
  for (const [airway, links] of getAirwayLinks()) {
    const atFix = nodesNamed(id).flatMap((node) => links.get(node) ?? []);
    if (atFix.length === 0) continue;
    const upperLimits = atFix.flatMap((link) =>
      link.edge.maxFL === undefined ? [] : [link.edge.maxFL],
    );
    summaries.push({
      identifier: airway,
      airwayType: atFix[0]?.edge.type ?? null,
      maximumAltitudeFt: upperLimits.length > 0 ? Math.max(...upperLimits) * 100 : null,
      fixCount: links.size,
    });
  }
  return summaries.sort((first, second) => first.identifier.localeCompare(second.identifier));
}

export interface NearestFixOptions {
  maxResults: number;
  searchRadiusNm: number;
  /** Keep only fixes that bring the aircraft closer to `towards` by at least progressBufferNm. */
  requireCloserToTarget: boolean;
  progressBufferNm: number;
}

export interface NearestFixCandidate {
  identifier: string;
  position: GeoPoint;
  distanceNm: number;
  score: number;
}

/** A graph fix as a candidate near `from`, or null when it is out of range or points away. */
function candidateFix(
  entry: { identifier: string; position: GeoPoint },
  geometry: { from: GeoPoint; towards: GeoPoint; directNm: number; bearingDeg: number },
  options: NearestFixOptions,
): NearestFixCandidate | null {
  const distance = distanceNm(geometry.from, entry.position);
  if (distance > options.searchRadiusNm || distance < 0.5) return null;
  const deflection = angleBetweenDeg(
    initialBearingDeg(geometry.from, entry.position),
    geometry.bearingDeg,
  );
  if (geometry.directNm > 1 && deflection > 120) return null;
  const remaining = distanceNm(entry.position, geometry.towards);
  if (options.requireCloserToTarget && remaining >= geometry.directNm - options.progressBufferNm)
    return null;
  return { ...entry, distanceNm: distance, score: distance * (1 + deflection / 90) };
}

/**
 * Airway fixes near `from`, ranked by distance with a penalty for pointing away from `towards`
 * (score = distance × (1 + deflection / 90°)); fixes more than 120° off are dropped.
 */
export function findNearestBundledAirwayFixes(
  from: GeoPoint,
  towards: GeoPoint,
  options: NearestFixOptions,
): NearestFixCandidate[] {
  const graph = getAirwayGraph();
  const geometry = {
    from,
    towards,
    directNm: distanceNm(from, towards),
    bearingDeg: initialBearingDeg(from, towards),
  };
  const candidates: NearestFixCandidate[] = [];
  for (const [node, [latitude, longitude]] of Object.entries(graph.coords)) {
    if (!graph.edges[node]?.some((edge) => edge.awy !== DIRECT)) continue;
    const candidate = candidateFix(
      { identifier: fixName(node), position: { latitude, longitude } },
      geometry,
      options,
    );
    if (candidate) candidates.push(candidate);
  }
  return candidates
    .sort((first, second) => first.score - second.score)
    .slice(0, options.maxResults);
}

/**
 * Fixes flown along `airway` after `entryFix`, up to and including `exitFix`,
 * or [] when the bundled graph has no section containing both.
 */
export function getBundledAirwayLeg(
  airway: string,
  entryFix: string,
  exitFix: string,
): AirwayFix[] {
  const sections = getBundledAirway(airway)?.sections ?? [];
  const entry = entryFix.toUpperCase();
  const exit = exitFix.toUpperCase();
  for (const section of sections) {
    const entryIndex = section.findIndex((fix) => fix.identifier === entry);
    const exitIndex = section.findIndex((fix) => fix.identifier === exit);
    if (entryIndex === -1 || exitIndex === -1) continue;
    return entryIndex < exitIndex
      ? section.slice(entryIndex + 1, exitIndex + 1)
      : section.slice(exitIndex, entryIndex).reverse();
  }
  return [];
}
