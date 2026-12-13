// Lazy loaders for the large bundled datasets, so importing the package stays cheap.
// Each dataset is imported once, on first use. Synchronous code that needs a
// dataset reads it through the accessor, after the tool has awaited the loader.

import { distanceNm } from "../utils/geodesy";
import type { AirwayGraph, Edge } from "./airway-graph";
import type { Airport } from "./airports";
import OCEANIC from "./oceanic.json";
import type { Waypoint } from "./waypoints";

/** Two positions of one name closer than this are the same point. */
const SAME_POINT_NM = 5;

let airwayGraph: AirwayGraph | undefined;
let airports: Airport[] | undefined;
let waypoints: Waypoint[] | undefined;

/**
 * The airway graph (~11 MB). Positions at exactly 0°N 0°E are left out: they are placeholders for a
 * missing position (82 fixes in the snapshot, none on an airway), not real points.
 */
export async function loadAirwayGraph(): Promise<AirwayGraph> {
  if (airwayGraph) return airwayGraph;
  const graph = (await import("./airway-graph")).AIRWAY_GRAPH;
  const coords = Object.fromEntries(
    Object.entries(graph.coords).filter(
      ([, [latitude, longitude]]) => latitude !== 0 || longitude !== 0,
    ),
  );
  airwayGraph = withOceanic({ ...graph, coords });
  return airwayGraph;
}

/**
 * The oceanic route segments and points of src/data/oceanic.json added to the graph, both ways. The
 * snapshot's build dropped every edge over 200 nm, which removed most oceanic routes.
 */
function withOceanic(graph: AirwayGraph): AirwayGraph {
  const coords = { ...graph.coords };
  for (const [id, [latitude, longitude]] of Object.entries(OCEANIC.points))
    coords[id] ??= [latitude, longitude];
  const edges: Record<string, Edge[]> = { ...graph.edges };
  const add = (from: string, edge: Edge) => {
    edges[from] = [...(edges[from] ?? []), edge];
  };
  for (const [from, to, awy, dist] of OCEANIC.segments as [string, string, string, number][]) {
    add(from, { to, awy, dist, type: "other" });
    add(to, { to: from, awy, dist, type: "other" });
  }
  return { ...graph, coords, edges };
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

/**
 * The waypoint database (~5 MB). Entries at exactly 0°N 0°E are left out: they are placeholders for
 * a missing position (550 VHF navaids in the snapshot), not real points.
 */
export async function loadWaypoints(): Promise<Waypoint[]> {
  if (waypoints) return waypoints;
  const database = (await import("./waypoints")).WAYPOINT_DATABASE.filter(
    (entry) => entry.coordinates.latitude !== 0 || entry.coordinates.longitude !== 0,
  );
  waypoints = [...database, ...oceanicWaypoints(database)];
  return waypoints;
}

/** The points of src/data/oceanic.json the waypoint database lacks (none of the same name nearby). */
function oceanicWaypoints(database: readonly Waypoint[]): Waypoint[] {
  const byName = new Map<string, Waypoint[]>();
  for (const entry of database)
    byName.set(entry.identifier, [...(byName.get(entry.identifier) ?? []), entry]);
  return Object.entries(OCEANIC.points)
    .map(([identifier, [latitude, longitude]]) => ({
      identifier,
      name: identifier,
      type: "WPT",
      coordinates: { latitude, longitude },
    }))
    .filter(
      (point) =>
        !(byName.get(point.identifier) ?? []).some(
          (entry) => distanceNm(entry.coordinates, point.coordinates) <= SAME_POINT_NM,
        ),
    );
}
