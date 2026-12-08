// Lazy loaders for the large bundled datasets, so importing the package stays cheap.
// Each dataset is imported once, on first use. Synchronous code that needs a
// dataset reads it through the accessor, after the tool has awaited the loader.

import type { AirwayGraph } from "./airway-graph";
import type { Airport } from "./airports";
import type { Waypoint } from "./waypoints";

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
  airwayGraph = { ...graph, coords };
  return airwayGraph;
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
  waypoints ??= (await import("./waypoints")).WAYPOINT_DATABASE.filter(
    (entry) => entry.coordinates.latitude !== 0 || entry.coordinates.longitude !== 0,
  );
  return waypoints;
}
