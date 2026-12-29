// Lazy loaders for the large bundled datasets, so importing the package stays cheap.
// Each dataset is imported once, on first use. Synchronous code that needs a
// dataset reads it through the accessor, after the tool has awaited the loader.

import { distanceNm } from "../utils/geodesy";
import type { AirwayGraph, Edge } from "./airway-graph";
import type { Airport } from "./airports";
import type { Waypoint } from "./waypoints";

/** Two positions of one name closer than this are the same point. */
const SAME_POINT_NM = 5;

let airwayGraph: AirwayGraph | undefined;
let airports: Airport[] | undefined;
let waypoints: Waypoint[] | undefined;

/**
 * src/data/airway-supplement.json (~1.4 MB): the US airways, North American Routes, oceanic points and
 * UK/Irish free-route airspace the snapshot lacks. Segments are [from, to, airway, nm, type, minFL,
 * maxFL, oneWay]. Each free-route area lists, per point, the points a direct leg may go to.
 */
interface AirwaySupplement {
  points: Record<string, [number, number]>;
  segments: [string, string, string, number, string, number | null, number | null, number][];
  fra: { name: string; minFL: number; maxFL: number | null; links: Record<string, string> }[];
}

let supplement: Promise<AirwaySupplement> | undefined;

function loadSupplement(): Promise<AirwaySupplement> {
  supplement ??= import("./airway-supplement.json").then(
    (module) => module.default as unknown as AirwaySupplement,
  );
  return supplement;
}

/**
 * The graph is keyed by bare identifier. A second place with a name the snapshot already uses on its
 * airways has the key "<name>~2" (from the supplement); this is the name to show for a key.
 */
export function fixName(key: string): string {
  return key.split("~")[0] ?? key;
}

/**
 * The airway graph (~11 MB) with the supplement merged in. Positions at exactly 0°N 0°E are left
 * out: they are placeholders for a missing position (82 fixes in the snapshot, none on an airway).
 */
export async function loadAirwayGraph(): Promise<AirwayGraph> {
  if (airwayGraph) return airwayGraph;
  const [graph, extra] = await Promise.all([
    import("./airway-graph").then((module) => module.AIRWAY_GRAPH),
    loadSupplement(),
  ]);
  const coords = Object.fromEntries(
    Object.entries(graph.coords).filter(
      ([, [latitude, longitude]]) => latitude !== 0 || longitude !== 0,
    ),
  );
  airwayGraph = withSupplement({ ...graph, coords }, extra);
  return airwayGraph;
}

/**
 * The supplement's points and segments added to the graph. Its positions win (a snapshot entry of the
 * same key is the same point, or one off the airways elsewhere), and its segment replaces a snapshot
 * segment of the same airway between the same fixes, to carry the published altitude limits. Free-route
 * links become one-way DCT edges of type "fra", limited to their area's levels.
 */
function withSupplement(graph: AirwayGraph, extra: AirwaySupplement): AirwayGraph {
  const coords = { ...graph.coords, ...extra.points };
  const edges: Record<string, Edge[]> = { ...graph.edges };
  const add = (from: string, edge: Edge) => {
    const others = (edges[from] ?? []).filter(
      (known) => known.to !== edge.to || known.awy !== edge.awy,
    );
    edges[from] = [...others, edge];
  };
  for (const [from, to, awy, dist, type, minFL, maxFL, oneWay] of extra.segments) {
    const limits = { ...(minFL === null ? {} : { minFL }), ...(maxFL === null ? {} : { maxFL }) };
    add(from, { to, awy, dist, type, ...limits });
    if (!oneWay) add(to, { to: from, awy, dist, type, ...limits });
  }
  for (const { minFL, maxFL, links } of extra.fra) {
    const limits = { minFL, ...(maxFL === null ? {} : { maxFL }) };
    for (const [from, targets] of Object.entries(links)) {
      const start = coords[from];
      if (!start) continue;
      const fresh = targets.split(" ").flatMap((to): Edge[] => {
        const end = coords[to];
        if (!end) return [];
        const dist = distanceNm(
          { latitude: start[0], longitude: start[1] },
          { latitude: end[0], longitude: end[1] },
        );
        return [{ to, awy: "DCT", dist: Math.round(dist * 100) / 100, type: "fra", ...limits }];
      });
      const known = (edges[from] ?? []).filter(
        (edge) => edge.awy !== "DCT" || !fresh.some((link) => link.to === edge.to),
      );
      edges[from] = [...known, ...fresh];
    }
  }
  return { ...graph, coords, edges };
}

/** Graph keys of the places named `name`: the name itself and its second place, if any. */
export function nodesNamed(name: string): string[] {
  const { coords } = getAirwayGraph();
  return [name, `${name}~2`].filter((key) => coords[key] !== undefined);
}

/** The airway graph, for synchronous code. Throws unless loadAirwayGraph() has resolved. */
export function getAirwayGraph(): AirwayGraph {
  if (!airwayGraph) throw new Error("Airway graph not loaded: await loadAirwayGraph() first");
  return airwayGraph;
}

/** The airport database (~1.5 MB). */
export async function loadAirports(): Promise<Airport[]> {
  airports ??= (await import("./airports")).COMPLETE_AIRPORT_DATABASE;
  return airports;
}

let runwayLengths: Readonly<Record<string, number>> | undefined;

/** Longest open runway of each bundled airport, feet (OurAirports runways, ~100 KB). */
export async function loadRunwayLengths(): Promise<Readonly<Record<string, number>>> {
  runwayLengths ??= (await import("./runway-lengths")).LONGEST_RUNWAY_FT;
  return runwayLengths;
}

/** src/data/us-fixes.json (~2 MB): the FAA's fixes, [lat, lon] by "<ICAO region> <country>" and name. */
interface UsFixes {
  fixes: Record<string, Record<string, [number, number]>>;
}

/** ICAO regions of the FAA's list outside North America: Hawaii, the Pacific islands and beyond. */
const isNorthAmerican = (icaoRegion: string): boolean => /^(K|PA|C|M|T)/.test(icaoRegion);

async function loadUsFixes(): Promise<Waypoint[]> {
  const { fixes } = (await import("./us-fixes.json")).default as unknown as UsFixes;
  return Object.entries(fixes).flatMap(([group, points]) => {
    const [icaoRegion = "", country = ""] = group.split(" ");
    const region = isNorthAmerican(icaoRegion) ? { region: "NORTH_AMERICA" } : {};
    return Object.entries(points).map(([identifier, [latitude, longitude]]) => ({
      identifier,
      name: identifier,
      type: "WYP",
      coordinates: { latitude, longitude },
      ...region,
      country,
    }));
  });
}

/**
 * The waypoint database (~5 MB) with the FAA's fixes and the airway supplement's points. Entries at exactly 0°N 0°E are left out: they are placeholders for
 * a missing position (550 VHF navaids in the snapshot), not real points.
 */
export async function loadWaypoints(): Promise<Waypoint[]> {
  if (waypoints) return waypoints;
  const database = (await import("./waypoints")).WAYPOINT_DATABASE.filter(
    (entry) => entry.coordinates.latitude !== 0 || entry.coordinates.longitude !== 0,
  );
  const [fixes, extra] = await Promise.all([loadUsFixes(), loadSupplement()]);
  const published = [...database, ...missingFrom(database, fixes)];
  waypoints = [...published, ...missingFrom(published, supplementPoints(extra))];
  return waypoints;
}

const supplementPoints = (extra: AirwaySupplement): Waypoint[] =>
  Object.entries(extra.points).map(([key, [latitude, longitude]]) => ({
    identifier: fixName(key),
    name: fixName(key),
    type: "WPT",
    coordinates: { latitude, longitude },
  }));

/** The points the list lacks (none of the same name nearby). */
function missingFrom(list: readonly Waypoint[], points: readonly Waypoint[]): Waypoint[] {
  const byName = new Map<string, Waypoint[]>();
  for (const entry of list)
    byName.set(entry.identifier, [...(byName.get(entry.identifier) ?? []), entry]);
  return points.filter(
    (point) =>
      !(byName.get(point.identifier) ?? []).some(
        (entry) => distanceNm(entry.coordinates, point.coordinates) <= SAME_POINT_NM,
      ),
  );
}
