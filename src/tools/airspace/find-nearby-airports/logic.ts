// find_nearby_airports: bundled OurAirports airports within a radius of an airport or a point,
// nearest first, with great-circle distance and bearing (Aviation Formulary).

import {
  navigationMetadata,
  staleDataNotes,
  type NavigationMetadata,
} from "../../navigation/shared/provenance";
import { variationAt } from "../../navigation/shared/route-legs";
import { distanceNm, initialBearingDeg, round, type GeoPoint } from "../../../utils/geodesy";
import { toMagneticDeg } from "../../../utils/magnetic/wmm";
import {
  bundledAirports,
  requireBundledAirport,
  type BundledAirport,
} from "../shared/airport-lookup";
import { SIZE_ORDER, type FindNearbyAirportsInput } from "./schema";

export interface NearbyAirport extends BundledAirport {
  distanceNm: number;
  /** From the origin to the airport, degrees true. */
  trueBearingDeg: number;
  /** Same bearing, magnetic (WMM2025 at the origin); null outside the model's dates. */
  magneticBearingDeg: number | null;
}

export interface NearbyAirportsResult {
  origin: { icao: string | null; name: string | null; latitude: number; longitude: number };
  radiusNm: number;
  airports: NearbyAirport[];
  /** Airports that matched, before maxResults. */
  totalFound: number;
  notes: string[];
  metadata: NavigationMetadata;
}

async function originOf(input: FindNearbyAirportsInput): Promise<NearbyAirportsResult["origin"]> {
  if (input.icao) {
    const airport = await requireBundledAirport(
      input.icao,
      "search by latitude and longitude instead",
    );
    return {
      icao: airport.icao,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
    };
  }
  return { icao: null, name: null, latitude: input.latitude ?? 0, longitude: input.longitude ?? 0 };
}

function isWanted(airport: BundledAirport, input: FindNearbyAirportsInput): boolean {
  if (input.requireScheduledService && !airport.hasScheduledService) return false;
  if (!input.minType) return true;
  const rank = SIZE_ORDER.indexOf(airport.type as (typeof SIZE_ORDER)[number]);
  return rank !== -1 && rank <= SIZE_ORDER.indexOf(input.minType);
}

function withBearing(
  origin: GeoPoint,
  airport: BundledAirport,
  variation: number | null,
): NearbyAirport {
  const bearing = initialBearingDeg(origin, airport);
  return {
    ...airport,
    distanceNm: round(distanceNm(origin, airport), 1),
    trueBearingDeg: Math.round(bearing) % 360,
    magneticBearingDeg: variation === null ? null : toMagneticDeg(bearing, variation),
  };
}

/** Airports within radiusNm of the origin, nearest first, the origin airport left out. */
export async function findNearbyAirports(
  input: FindNearbyAirportsInput,
  now = new Date(),
): Promise<NearbyAirportsResult> {
  const origin = await originOf(input);
  const variation = variationAt(origin, now);
  const latitudeWindow = input.radiusNm / 60;
  const matches = (await bundledAirports())
    .filter(
      (airport) =>
        airport.icao !== origin.icao &&
        Math.abs(airport.latitude - origin.latitude) <= latitudeWindow &&
        isWanted(airport, input),
    )
    .map((airport) => withBearing(origin, airport, variation))
    .filter((airport) => airport.distanceNm <= input.radiusNm)
    .sort((first, second) => first.distanceNm - second.distanceNm);
  const metadata = navigationMetadata(["airports"]);
  const notes = [
    "Positions and types are from the bundled OurAirports snapshot; get_airport gives runways and frequencies.",
    ...(variation === null ? ["Magnetic bearings are null: WMM2025 covers 2025.0-2030.0."] : []),
    ...staleDataNotes(metadata),
  ];
  return {
    origin,
    radiusNm: input.radiusNm,
    airports: matches.slice(0, input.maxResults),
    totalFound: matches.length,
    notes,
    metadata,
  };
}
