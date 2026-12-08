// Airports from the bundled OurAirports snapshot (src/data/airports.ts), with no network.

import { loadAirports } from "../../../data/loaders";
import type { GeoPoint } from "../../../utils/geodesy";

export const AIRPORT_TYPES = [
  "large_airport",
  "medium_airport",
  "small_airport",
  "heliport",
  "seaplane_base",
] as const;

/** OurAirports type; "other" for anything the snapshot adds later. */
export type AirportType = (typeof AIRPORT_TYPES)[number] | "other";

export interface BundledAirport extends GeoPoint {
  icao: string;
  name: string;
  type: AirportType;
  hasScheduledService: boolean;
}

const KNOWN_TYPES = new Set<string>(AIRPORT_TYPES);

let cached: { list: BundledAirport[]; byIcao: Map<string, BundledAirport> } | undefined;

async function index() {
  if (cached) return cached;
  const list = (await loadAirports()).map(toBundled);
  cached = { list, byIcao: new Map(list.map((airport) => [airport.icao, airport])) };
  return cached;
}

/** Every bundled airport in the shape the tools return (built once). */
export async function bundledAirports(): Promise<readonly BundledAirport[]> {
  return (await index()).list;
}

function toBundled(airport: Awaited<ReturnType<typeof loadAirports>>[number]): BundledAirport {
  return {
    icao: airport.icao,
    name: airport.name,
    latitude: airport.lat,
    longitude: airport.lon,
    type: KNOWN_TYPES.has(airport.type) ? (airport.type as AirportType) : "other",
    hasScheduledService: airport.scheduled_service === "yes",
  };
}

/** The bundled airport with this ICAO code, or undefined. */
export async function findBundledAirport(icao: string): Promise<BundledAirport | undefined> {
  return (await index()).byIcao.get(icao);
}

/** The bundled airport with this ICAO code; throws an actionable error (ending with `hint`) when it is not there. */
export async function requireBundledAirport(icao: string, hint: string): Promise<BundledAirport> {
  const airport = await findBundledAirport(icao);
  if (!airport) {
    throw new Error(
      `${icao} is not in the bundled airport database (OurAirports, airports with an ICAO code). Check the code, or ${hint}.`,
    );
  }
  return airport;
}
