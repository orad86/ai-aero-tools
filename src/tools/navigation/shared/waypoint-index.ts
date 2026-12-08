// Waypoint lookups over the bundled waypoint database, indexed by identifier on first use.
//
// The database's own type labels are unreliable (it labels about 7,600 five-letter fixes and 7,100
// airport codes "NDB"), so each entry gets a `kind` from the ICAO naming rules instead:
// - significant points not marked by a navaid have five-letter name-codes (ICAO Annex 11,
//   Appendix 2), so a five-character identifier is a fix;
// - VOR, DME and NDB identifications are two or three letters in Morse code (ICAO Annex 10,
//   Volume I, Radio Navigation Aids);
// - a four-character identifier that is an airport ICAO code in the airport database is an airport.

import type { Airport } from "../../../data/airports";
import { loadAirports, loadWaypoints } from "../../../data/loaders";
import type { Waypoint } from "../../../data/waypoints";

export type WaypointKind = "airport" | "fix" | "ndb" | "vhf_navaid" | "unknown";

export interface IndexedWaypoint {
  identifier: string;
  name: string;
  kind: WaypointKind;
  latitude: number;
  longitude: number;
  /** Region label of the database (EUROPE, MIDDLE_EAST, ...); null when unknown. */
  region: string | null;
  /** Country code of the database; null when unknown. */
  country: string | null;
}

export interface WaypointIndex {
  byIdentifier: ReadonlyMap<string, readonly IndexedWaypoint[]>;
  all: readonly IndexedWaypoint[];
  airports: ReadonlyMap<string, Airport>;
}

const known = (value: string | undefined): string | null =>
  value && value !== "UNKNOWN" ? value : null;

/** The kind of a database entry, from the ICAO identifier rules above. */
export function waypointKind(
  entry: Pick<Waypoint, "identifier" | "type">,
  airports: ReadonlyMap<string, Airport>,
): WaypointKind {
  const length = entry.identifier.length;
  if (entry.type === "ARP") return "airport";
  if (length >= 5) return "fix";
  if (length === 4) return airports.has(entry.identifier) ? "airport" : "unknown";
  if (entry.type === "NDB") return "ndb";
  if (entry.type === "VHF" || entry.type === "VOR") return "vhf_navaid";
  return entry.type === "WYP" ? "fix" : "unknown";
}

let index: Promise<WaypointIndex> | undefined;

async function buildIndex(): Promise<WaypointIndex> {
  const [waypoints, airportList] = await Promise.all([loadWaypoints(), loadAirports()]);
  const airports = new Map(airportList.map((airport) => [airport.icao, airport]));
  const all = waypoints.map((entry): IndexedWaypoint => ({
    identifier: entry.identifier,
    name: entry.name,
    kind: waypointKind(entry, airports),
    latitude: entry.coordinates.latitude,
    longitude: entry.coordinates.longitude,
    region: known(entry.region),
    country: known(entry.country),
  }));
  const byIdentifier = new Map<string, IndexedWaypoint[]>();
  for (const entry of all) {
    const list = byIdentifier.get(entry.identifier) ?? [];
    list.push(entry);
    byIdentifier.set(entry.identifier, list);
  }
  return { byIdentifier, all, airports };
}

/** The waypoint index, built once (a failed build is retried on the next call). */
export function loadWaypointIndex(): Promise<WaypointIndex> {
  index ??= buildIndex().catch((error: unknown) => {
    index = undefined;
    throw error;
  });
  return index;
}

/** Regions used by the database, for input validation. */
export const WAYPOINT_REGIONS = [
  "EUROPE",
  "MIDDLE_EAST",
  "AFRICA",
  "ASIA",
  "CENTRAL_ASIA",
  "NORTH_AMERICA",
  "SOUTH_AMERICA",
] as const;
