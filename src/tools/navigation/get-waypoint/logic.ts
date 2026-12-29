// get_waypoint: exact identifier lookups and radius searches over the bundled waypoint database,
// the airport database and, on request, the Israeli CVFR reporting points.

import { loadAirwayGraph, nodesNamed } from "../../../data/loaders";
import { VFR_WAYPOINTS_IL, VFR_WAYPOINTS_IL_BY_ID } from "../../../data/vfr-waypoints-il";
import { distanceNm, initialBearingDeg, round, type GeoPoint } from "../../../utils/geodesy";
import { coordinatesPoint } from "../shared/coordinates";
import { navigationMetadata, staleDataNotes, type NavigationMetadata } from "../shared/provenance";
import { variationAt, wholeCourseDeg } from "../shared/route-legs";
import {
  loadWaypointIndex,
  type IndexedWaypoint,
  type WaypointIndex,
  type WaypointKind,
} from "../shared/waypoint-index";
import type { GetWaypointInput } from "./schema";

type PointKind = WaypointKind | "cvfr" | "coordinates";
type Candidate = Omit<IndexedWaypoint, "kind"> & { kind: PointKind };

export interface WaypointOutput {
  identifier: string;
  name: string;
  kind: PointKind;
  latitude: number;
  longitude: number;
  region: string | null;
  country: string | null;
  /** WMM2025 variation at the point, degrees, east positive; null outside 2025-2030. */
  magneticVariationDeg: number | null;
  /** From the given latitude/longitude, when given. */
  distanceNm?: number;
  /** Initial true bearing from the given latitude/longitude, 001-360, when given. */
  bearingDeg?: number;
}

export interface WaypointResult {
  searchType: "identifier" | "radius";
  count: number;
  waypoints: WaypointOutput[];
  notes: string[];
  metadata: NavigationMetadata;
}

const cvfrCandidate = (point: (typeof VFR_WAYPOINTS_IL)[number]): Candidate => ({
  identifier: point.identifier,
  name: point.name,
  kind: "cvfr",
  ...point.coordinates,
  region: point.region,
  country: point.country,
});

/** Index entries for an identifier, plus the airport database entry when the index lacks it. */
function identifierCandidates(
  index: WaypointIndex,
  input: GetWaypointInput,
  id: string,
): Candidate[] {
  const position = coordinatesPoint(id);
  if (position) {
    const kind = "coordinates";
    return [{ identifier: id, name: id, kind, ...position, region: null, country: null }];
  }
  const entries: Candidate[] = [...(index.byIdentifier.get(id) ?? [])];
  const airport = index.airports.get(id);
  if (airport && !entries.some((entry) => entry.kind === "airport")) {
    entries.push({
      identifier: id,
      name: airport.name,
      kind: "airport",
      latitude: airport.lat,
      longitude: airport.lon,
      region: null,
      country: null,
    });
  }
  const cvfr = input.includeCvfr ? VFR_WAYPOINTS_IL_BY_ID.get(id) : undefined;
  if (cvfr) entries.unshift(cvfrCandidate(cvfr));
  return entries;
}

const passesFilters = (input: GetWaypointInput) => (candidate: Candidate) =>
  (input.kind === undefined || candidate.kind === input.kind) &&
  (input.region === undefined || candidate.region === input.region);

function describe(candidate: Candidate, center: GeoPoint | null, date: Date): WaypointOutput {
  const output: WaypointOutput = {
    ...candidate,
    magneticVariationDeg: variationAt(candidate, date),
  };
  if (!center) return output;
  return {
    ...output,
    distanceNm: round(distanceNm(center, candidate), 1),
    bearingDeg: wholeCourseDeg(initialBearingDeg(center, candidate)),
  };
}

const centerOf = (input: GetWaypointInput): GeoPoint | null =>
  input.latitude === undefined || input.longitude === undefined
    ? null
    : { latitude: input.latitude, longitude: input.longitude };

function byDistance(center: GeoPoint | null) {
  return (first: Candidate, second: Candidate) =>
    center ? distanceNm(center, first) - distanceNm(center, second) : 0;
}

/** Fixes on a bundled airway that the waypoint list lacks (mostly outside Europe and the US). */
async function airwayCandidates(id: string): Promise<Candidate[]> {
  const { coords } = await loadAirwayGraph();
  return nodesNamed(id).flatMap((key) => {
    const position = coords[key];
    if (!position) return [];
    const [latitude, longitude] = position;
    const kind = id.length >= 5 ? "fix" : "unknown";
    return [{ identifier: id, name: id, kind, latitude, longitude, region: null, country: null }];
  });
}

async function lookUp(input: GetWaypointInput, id: string, date: Date): Promise<WaypointOutput[]> {
  const index = await loadWaypointIndex();
  const center = centerOf(input);
  const listed = identifierCandidates(index, input, id);
  const candidates = listed.length > 0 ? listed : await airwayCandidates(id);
  const matches = candidates.filter(passesFilters(input));
  if (matches.length === 0) {
    const cvfrHint = input.includeCvfr ? "" : " For an Israeli CVFR point, set includeCvfr: true.";
    throw new Error(
      `No point ${id}${input.kind ? ` of kind ${input.kind}` : ""}${input.region ? ` in ${input.region}` : ""} in the bundled data. Check the spelling, or search around a position with latitude and longitude.${cvfrHint}`,
    );
  }
  return matches.sort(byDistance(center)).map((match) => describe(match, center, date));
}

async function searchRadius(
  input: GetWaypointInput,
  center: GeoPoint,
  date: Date,
): Promise<WaypointOutput[]> {
  const index = await loadWaypointIndex();
  const pool: Candidate[] = input.includeCvfr
    ? [...index.all, ...VFR_WAYPOINTS_IL.map(cvfrCandidate)]
    : [...index.all];
  return pool
    .filter(passesFilters(input))
    .filter((candidate) => distanceNm(center, candidate) <= input.radiusNm)
    .sort(byDistance(center))
    .slice(0, input.maxResults)
    .map((candidate) => describe(candidate, center, date));
}

export async function getWaypoint(
  input: GetWaypointInput,
  date = new Date(),
): Promise<WaypointResult> {
  const metadata = navigationMetadata([
    "waypoints",
    "usFixes",
    "airwayGraph",
    "airports",
    ...(input.includeCvfr ? (["cvfr"] as const) : []),
  ]);
  const notes = staleDataNotes(metadata);
  const center = centerOf(input);
  if (input.identifier !== undefined) {
    const waypoints = await lookUp(input, input.identifier, date);
    if (waypoints.length > 1 && !center) {
      notes.push(
        `${String(waypoints.length)} points share the identifier ${input.identifier}; give latitude and longitude to rank them by distance.`,
      );
    }
    return { searchType: "identifier", count: waypoints.length, waypoints, notes, metadata };
  }
  if (!center)
    throw new Error("Give an identifier, or latitude and longitude for a radius search.");
  const waypoints = await searchRadius(input, center, date);
  if (waypoints.length === 0)
    notes.push(`No point within ${String(input.radiusNm)} nm; try a larger radiusNm.`);
  return { searchType: "radius", count: waypoints.length, waypoints, notes, metadata };
}
