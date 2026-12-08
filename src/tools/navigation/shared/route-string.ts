// Expands an ICAO route string (flight plan Item 15) into every point flown, from the bundled data:
// airways become the fixes along them, coordinates become points, and speed/level changes, DCT and
// procedure names are skipped. Each token that cannot be placed is skipped with a note.

import { loadAirwayGraph } from "../../../data/loaders";
import type { GeoPoint } from "../../../utils/geodesy";
import { getBundledAirwayLeg } from "../graph/bundled-airways";
import { resolvePoint } from "./resolve-point";

export interface RoutePoint extends GeoPoint {
  identifier: string;
  /** How the point is reached from the previous one: an airway, or DCT. */
  via: string;
}

export interface ExpandedRoute {
  points: RoutePoint[];
  notes: string[];
}

/** ATS route designator (ICAO Annex 11, Appendix 1): optional K/U/S prefix, letter, 1-3 digits, optional suffix. */
const AIRWAY = /^[KUS]?[ABGHJLMNPQRTVWYZ]\d{1,3}[A-Z]?$/;
/** Speed and level (Item 15 a/b), e.g. N0450F350, M082F370, K0830S1130. */
const SPEED_LEVEL = /^(?:[NK]\d{4}|M\d{3})(?:[FS]\d{3,4}|[AM]\d{3,4}|VFR)$/;
/** A SID or STAR designator (ICAO Annex 11, Appendix 3), e.g. SUVOX1A. Not in the bundled data. */
const PROCEDURE = /^[A-Z]{2,5}\d[A-Z]$/;
/** Coordinates (Item 15 c): 46N078W or 4620N07805W. */
const COORDINATES = /^(\d{2})(\d{2})?([NS])(\d{3})(\d{2})?([EW])$/;
const SKIPPED = new Set(["DCT", "IFR", "VFR", "OAT", "GAT"]);

/** A coordinates token as a point, or null. */
export function coordinatesPoint(token: string): GeoPoint | null {
  const match = COORDINATES.exec(token);
  if (!match) return null;
  const [, latDeg = "0", latMin = "0", ns, lonDeg = "0", lonMin = "0", ew] = match;
  const latitude = (Number(latDeg) + Number(latMin) / 60) * (ns === "S" ? -1 : 1);
  const longitude = (Number(lonDeg) + Number(lonMin) / 60) * (ew === "W" ? -1 : 1);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

/** The route's tokens, upper-cased, without the speed/level part of "POINT/N0450F350". */
function tokensOf(route: string): string[] {
  return route
    .toUpperCase()
    .split(/\s+/)
    .map((token) => token.split("/")[0] ?? "")
    .filter((token) => token !== "" && !SKIPPED.has(token) && !SPEED_LEVEL.test(token));
}

async function airwayFixes(airway: string, from: string, to: string): Promise<RoutePoint[]> {
  const points: RoutePoint[] = [];
  for (const fix of getBundledAirwayLeg(airway, from, to)) {
    const position =
      fix.latitude !== null && fix.longitude !== null
        ? { latitude: fix.latitude, longitude: fix.longitude }
        : await resolvePoint(fix.identifier, { includeAirwayGraph: true });
    if (position)
      points.push({
        identifier: fix.identifier,
        latitude: position.latitude,
        longitude: position.longitude,
        via: airway,
      });
  }
  return points;
}

async function pointOf(token: string, previous: GeoPoint | undefined): Promise<RoutePoint | null> {
  const coordinates = coordinatesPoint(token);
  if (coordinates) return { identifier: token, ...coordinates, via: "DCT" };
  const resolved = await resolvePoint(token, { includeAirwayGraph: true, near: previous });
  return resolved
    ? { identifier: token, latitude: resolved.latitude, longitude: resolved.longitude, via: "DCT" }
    : null;
}

interface Walk {
  points: RoutePoint[];
  notes: string[];
  /** The airway that reaches the next point, while one is pending. */
  airway: string | null;
}

async function addPoint(walk: Walk, token: string): Promise<void> {
  const previous = walk.points[walk.points.length - 1];
  if (previous?.identifier === token) return;
  const point = await pointOf(token, previous);
  if (!point) {
    walk.notes.push(`${token} is not in the bundled data: skipped (flown direct).`);
    return;
  }
  const { airway } = walk;
  walk.airway = null;
  if (!airway || !previous) {
    walk.points.push(point);
    return;
  }
  const fixes = await airwayFixes(airway, previous.identifier, token);
  if (fixes.length === 0) {
    walk.notes.push(
      `${airway} from ${previous.identifier} to ${token} is not in the bundled airway data: flown direct.`,
    );
    walk.points.push(point);
    return;
  }
  walk.points.push(...fixes);
}

/**
 * Every point of `route` between `departure` and `destination` (both resolved first), airway fixes
 * included. Throws when an end cannot be resolved.
 */
export async function expandRouteString(
  route: string,
  ends: { departure: string; destination: string },
): Promise<ExpandedRoute> {
  await loadAirwayGraph();
  const walk: Walk = { points: [], notes: [], airway: null };
  for (const token of [ends.departure, ...tokensOf(route), ends.destination]) {
    if (AIRWAY.test(token) && walk.points.length > 0) walk.airway = token;
    else if (PROCEDURE.test(token))
      walk.notes.push(`${token} (SID/STAR) is not in the bundled data: skipped.`);
    else await addPoint(walk, token);
  }
  const first = walk.points[0];
  const last = walk.points[walk.points.length - 1];
  if (first?.identifier !== ends.departure || last?.identifier !== ends.destination)
    throw new Error(`${ends.departure} or ${ends.destination} is not in the bundled airport data.`);
  return { points: walk.points, notes: walk.notes };
}
