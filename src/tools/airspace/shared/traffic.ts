// Live aircraft near a point, each with its distance and bearing from the point and, for an airport,
// what it appears to be doing. The movement is read from the report alone (vertical rate, pressure
// altitude, track against the bearing to the airport); it is an inference, not ATC data.

import { fetchTrafficAround, type TrafficSource } from "../../../utils/adsb/area";
import type { AircraftPosition } from "../../../utils/adsb/reports";
import {
  angleBetweenDeg,
  distanceNm,
  initialBearingDeg,
  round,
  type GeoPoint,
} from "../../../utils/geodesy";

export type Movement = "on_ground" | "arriving" | "departing" | "other" | "unknown";

export interface NearbyAircraft extends AircraftPosition {
  latitude: number;
  longitude: number;
  distanceNm: number;
  /** Bearing from the centre (the airport) to the aircraft, degrees true. */
  bearingFromCenterDeg: number;
}

export interface TrafficAircraft extends NearbyAircraft {
  movement: Movement;
}

/** Climb or descent rate that counts as climbing or descending, feet per minute. */
export const VERTICAL_RATE_THRESHOLD_FPM = 300;
/** Height above the airport below which a climb or descent is taken as a departure or an arrival, feet. */
export const TERMINAL_HEIGHT_FT = 10_000;
/** Within this distance of the airport reference point a track says little about direction, NM. */
const NEAR_AIRPORT_NM = 3;

export const MOVEMENT_NOTE = `Movement is inferred from each report: arriving = descending at ${String(VERTICAL_RATE_THRESHOLD_FPM)} fpm or more below ${String(TERMINAL_HEIGHT_FT)} ft above the airport (pressure altitude; airport elevation when known, else sea level) and heading toward the airport (or within ${String(NEAR_AIRPORT_NM)} NM of it); departing = climbing likewise and heading away; other = airborne otherwise; unknown = no vertical rate, track or altitude.`;

export interface TrafficQuery {
  center: GeoPoint;
  radiusNm: number;
}

/** Aircraft with a position inside the radius, nearest first, and the source that answered. */
export async function aircraftAround(
  query: TrafficQuery,
  sources?: readonly TrafficSource[],
): Promise<{ source: string; aircraft: NearbyAircraft[] }> {
  const snapshot = await fetchTrafficAround({ ...query.center, radiusNm: query.radiusNm }, sources);
  const aircraft = snapshot.aircraft.flatMap((report): NearbyAircraft[] => {
    if (report.latitude === null || report.longitude === null) return [];
    const position = { latitude: report.latitude, longitude: report.longitude };
    const distance = distanceNm(query.center, position);
    if (distance > query.radiusNm) return [];
    return [
      {
        ...report,
        ...position,
        distanceNm: round(distance, 1),
        bearingFromCenterDeg: Math.round(initialBearingDeg(query.center, position)) % 360,
      },
    ];
  });
  aircraft.sort((first, second) => first.distanceNm - second.distanceNm);
  return { source: snapshot.source, aircraft };
}

/**
 * Arriving, departing, other or unknown, for an aircraft near an airport (see MOVEMENT_NOTE).
 * `airportElevationFt` raises the terminal band at high airports (La Paz, Bogotá); 0 when unknown.
 */
export function movementOf(aircraft: NearbyAircraft, airportElevationFt = 0): Movement {
  if (aircraft.isOnGround) return "on_ground";
  const { verticalRateFpm: rate, trackDeg: track, baroAltitudeFt: altitude } = aircraft;
  if (rate === null || track === null || altitude === null) return "unknown";
  const terminalTopFt = airportElevationFt + TERMINAL_HEIGHT_FT;
  if (altitude >= terminalTopFt || Math.abs(rate) < VERTICAL_RATE_THRESHOLD_FPM) {
    return "other";
  }
  return terminalMovement(aircraft, { rate, track });
}

/** A low aircraft climbing or descending: arriving or departing by its track against the airport. */
function terminalMovement(
  aircraft: NearbyAircraft,
  report: { rate: number; track: number },
): Movement {
  const bearingToAirport = (aircraft.bearingFromCenterDeg + 180) % 360;
  const isNear = aircraft.distanceNm <= NEAR_AIRPORT_NM;
  const isTowardAirport = angleBetweenDeg(report.track, bearingToAirport) < 90;
  if (report.rate < 0) return isNear || isTowardAirport ? "arriving" : "other";
  return isNear || !isTowardAirport ? "departing" : "other";
}

const SECTORS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type Sector = (typeof SECTORS)[number];

/** The 45° compass sector a bearing falls in (N is 337.5°-22.5°). */
export function sectorOf(bearingDeg: number): Sector {
  return SECTORS[Math.round(bearingDeg / 45) % 8] ?? "N";
}

/** How many of the aircraft lie in each sector seen from the airport (sectors with none left out). */
export function countBySector(
  aircraft: readonly NearbyAircraft[],
): Partial<Record<Sector, number>> {
  const counts: Partial<Record<Sector, number>> = {};
  for (const item of aircraft) {
    const sector = sectorOf(item.bearingFromCenterDeg);
    counts[sector] = (counts[sector] ?? 0) + 1;
  }
  return counts;
}
