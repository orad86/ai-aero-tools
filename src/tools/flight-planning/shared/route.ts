// Distances and positions along a route of points.

import { distanceNm, intermediatePoint, round, type GeoPoint } from "../../../utils/geodesy";
import type { RoutePoint } from "./schemas";

/** Consecutive pairs [from, to]: the legs of a route. */
export function legPairs<T>(points: readonly T[]): [T, T][] {
  const pairs: [T, T][] = [];
  let previous: T | undefined;
  for (const point of points) {
    if (previous !== undefined) pairs.push([previous, point]);
    previous = point;
  }
  return pairs;
}

/** Length of each leg, NM. */
export function legDistancesNm(points: readonly GeoPoint[]): number[] {
  return legPairs(points).map(([from, to]) => distanceNm(from, to));
}

/** Total route length, NM. */
export function routeLengthNm(points: readonly GeoPoint[]): number {
  return legDistancesNm(points).reduce((sum, leg) => sum + leg, 0);
}

export interface PositionOnRoute {
  position: GeoPoint;
  /** The leg's nearer endpoint identifier, when the route names it. */
  nearestIdentifier?: string;
}

/** The point `distance` NM along the route (great-circle legs). Clamped to the route ends. */
export function positionAlongRoute(
  points: readonly RoutePoint[],
  distance: number,
): PositionOnRoute {
  let covered = 0;
  for (const [start, end] of legPairs(points)) {
    const legNm = distanceNm(start, end);
    if (covered + legNm >= distance) {
      const fraction = legNm === 0 ? 0 : (distance - covered) / legNm;
      const nearer = fraction < 0.5 ? start : end;
      return {
        position: rounded(intermediatePoint(start, end, fraction)),
        nearestIdentifier: nearer.identifier,
      };
    }
    covered += legNm;
  }
  const last = points[points.length - 1];
  if (!last) throw new Error("routePoints is empty.");
  return { position: rounded(last), nearestIdentifier: last.identifier };
}

function rounded(point: GeoPoint): GeoPoint {
  return { latitude: round(point.latitude, 4), longitude: round(point.longitude, 4) };
}
