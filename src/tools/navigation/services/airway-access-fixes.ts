// Airway fixes near an airport where a route can join (departure) or leave (arrival) the airway
// network, from the bundled airway graph. Not published SIDs or STARs: those are not in the data.

import { loadAirwayGraph } from "../../../data/loaders";
import { angleBetweenDeg, initialBearingDeg, round, type GeoPoint } from "../../../utils/geodesy";
import { toMagneticDeg } from "../../../utils/magnetic/wmm";
import { findBundledAirwaysByFix, findNearestBundledAirwayFixes } from "../graph/bundled-airways";
import { navigationMetadata, staleDataNotes, type NavigationMetadata } from "../shared/provenance";
import { resolvePoint } from "../shared/resolve-point";
import { variationAt, wholeCourseDeg } from "../shared/route-legs";

export interface AccessFix {
  fix: string;
  latitude: number;
  longitude: number;
  /** Great-circle distance from the airport, nautical miles. */
  distanceNm: number;
  /** Initial true bearing from the airport, 001-360. */
  bearingDeg: number;
  /** Magnetic bearing from the airport (WMM2025); null outside 2025-2030. */
  magneticBearingDeg: number | null;
  /** Angle between airport→fix and airport→other end of the flight; null without the other end. */
  alignmentDeflectionDeg: number | null;
  /** Airways through the fix. */
  airways: string[];
}

export interface AccessFixResult {
  airport: { icao: string; name: string; latitude: number; longitude: number };
  fixes: AccessFix[];
  notes: string[];
  metadata: NavigationMetadata;
}

/** Search rings, nautical miles: widen until some airway fix is found. */
const SEARCH_RADII_NM = [50, 100, 150] as const;
/** With the other end known, a fix must bring the flight at least this much closer to it. */
const PROGRESS_BUFFER_NM = 5;

interface Geometry {
  airport: GeoPoint;
  other: GeoPoint | null;
  date: Date;
}

function describeFix(
  candidate: { identifier: string; position: GeoPoint; distanceNm: number },
  geometry: Geometry,
): AccessFix {
  const bearing = initialBearingDeg(geometry.airport, candidate.position);
  const variation = variationAt(geometry.airport, geometry.date);
  const towardOther = geometry.other ? initialBearingDeg(geometry.airport, geometry.other) : null;
  return {
    fix: candidate.identifier,
    ...candidate.position,
    distanceNm: round(candidate.distanceNm, 1),
    bearingDeg: wholeCourseDeg(bearing),
    magneticBearingDeg: variation === null ? null : toMagneticDeg(bearing, variation),
    alignmentDeflectionDeg:
      towardOther === null ? null : Math.round(angleBetweenDeg(bearing, towardOther)),
    airways: findBundledAirwaysByFix(candidate.identifier).map((airway) => airway.identifier),
  };
}

async function airportPoint(icao: string): Promise<AccessFixResult["airport"]> {
  const point = await resolvePoint(icao);
  if (point?.kind !== "airport") {
    throw new Error(
      `Unknown airport ${icao}: not in the bundled airport database. Use a 4-letter ICAO code, e.g. LCLK.`,
    );
  }
  return { icao, name: point.name, latitude: point.latitude, longitude: point.longitude };
}

/**
 * Airway fixes near `airportIcao`, ranked by distance with a penalty for pointing away from
 * `otherIcao` (the destination for a departure, the origin for an arrival).
 */
export async function findAirwayAccessFixes(
  airportIcao: string,
  otherIcao: string | undefined,
  maxResults: number,
): Promise<AccessFixResult> {
  await loadAirwayGraph();
  const airport = await airportPoint(airportIcao);
  const other = otherIcao ? await airportPoint(otherIcao) : null;
  const geometry: Geometry = { airport, other, date: new Date() };
  for (const searchRadiusNm of SEARCH_RADII_NM) {
    const candidates = findNearestBundledAirwayFixes(airport, other ?? airport, {
      maxResults,
      searchRadiusNm,
      requireCloserToTarget: other !== null,
      progressBufferNm: other ? PROGRESS_BUFFER_NM : 0,
    });
    if (candidates.length > 0) {
      const metadata = navigationMetadata(["airwayGraph", "airports"]);
      const notes = [
        `Nearest airway fixes within ${String(searchRadiusNm)} nm, not published SIDs or STARs (not in the bundled data; ATC assigns them).`,
        ...staleDataNotes(metadata),
      ];
      return {
        airport,
        fixes: candidates.map((candidate) => describeFix(candidate, geometry)),
        notes,
        metadata,
      };
    }
  }
  throw new Error(
    `No airway fix within ${String(SEARCH_RADII_NM[SEARCH_RADII_NM.length - 1])} nm of ${airportIcao}${otherIcao ? ` toward ${otherIcao}` : ""}. The bundled airway graph is most complete for Europe, the Middle East and North Africa.`,
  );
}
