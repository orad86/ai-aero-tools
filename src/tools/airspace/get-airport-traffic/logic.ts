// get_airport_traffic: live aircraft around an airport, each with what it appears to be doing.

import type { TrafficSource } from "../../../utils/adsb/area";
import { requireBundledAirport } from "../shared/airport-lookup";
import {
  MOVEMENT_NOTE,
  aircraftAround,
  countBySector,
  movementOf,
  type Movement,
  type Sector,
  type TrafficAircraft,
} from "../shared/traffic";
import type { GetAirportTrafficInput } from "./schema";

export interface AirportTrafficResult {
  airport: { icao: string; name: string; latitude: number; longitude: number };
  radiusNm: number;
  source: string;
  observedAtUtc: string;
  counts: Record<Movement | "total", number>;
  /** Where arriving and departing aircraft are, seen from the airport (45° sectors). */
  arrivalsBySector: Partial<Record<Sector, number>>;
  departuresBySector: Partial<Record<Sector, number>>;
  /** Nearest first, at most maxResults. */
  aircraft: TrafficAircraft[];
  isTruncated: boolean;
  notes: string[];
}

function countsOf(aircraft: readonly TrafficAircraft[]): AirportTrafficResult["counts"] {
  const counts = {
    total: aircraft.length,
    on_ground: 0,
    arriving: 0,
    departing: 0,
    other: 0,
    unknown: 0,
  };
  for (const item of aircraft) counts[item.movement] += 1;
  return counts;
}

/** Aircraft within radiusNm of the airport from the first ADS-B source that answers. */
export async function getAirportTraffic(
  input: GetAirportTrafficInput,
  sources?: readonly TrafficSource[],
): Promise<AirportTrafficResult> {
  const airport = await requireBundledAirport(
    input.icao,
    "count traffic around its position with get_airspace_density",
  );
  const { source, aircraft } = await aircraftAround(
    { center: airport, radiusNm: input.radiusNm },
    sources,
  );
  const classified = aircraft.map((item) => ({ ...item, movement: movementOf(item) }));
  return {
    airport: {
      icao: airport.icao,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
    },
    radiusNm: input.radiusNm,
    source,
    observedAtUtc: new Date().toISOString(),
    counts: countsOf(classified),
    arrivalsBySector: countBySector(classified.filter((item) => item.movement === "arriving")),
    departuresBySector: countBySector(classified.filter((item) => item.movement === "departing")),
    aircraft: classified.slice(0, input.maxResults),
    isTruncated: classified.length > input.maxResults,
    notes: [
      MOVEMENT_NOTE,
      "Only aircraft that broadcast ADS-B or are tracked by MLAT and are in range of a community receiver appear; coverage varies by area and altitude.",
    ],
  };
}
