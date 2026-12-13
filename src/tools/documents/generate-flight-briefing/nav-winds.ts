// Winds and temperatures for the briefing's nav log: GFS (get_winds_aloft's source) along the route,
// plus the alternate airport, at standard levels below the cruise level, the cruise and step levels
// and the alternate's level. Up to 19 route points are used as they are when they lie no more than
// 150 NM apart on average; otherwise the route is sampled about every 150 NM (at most 59 positions),
// fetched 20 at a time. The nav log interpolates between
// levels and positions.

import { routeLengthNm, positionAlongRoute } from "../../flight-planning/shared/route";
import type { WindLevel } from "../../navigation/generate-nav-log/schema";
import type { RoutePoint } from "../../navigation/shared/route-string";
import { getWindsAloft } from "../../weather/get-winds-aloft/logic";
import type { WindsAloftPoint } from "../../weather/get-winds-aloft/schema";

/** get_winds_aloft takes at most this many points per call. */
const WINDS_PER_CALL = 20;
/** Route points used as they are; the alternate makes the 20th. */
const MAX_ROUTE_POINTS = WINDS_PER_CALL - 1;
/** Spacing of the wind positions on a long route, NM. */
const SAMPLE_SPACING_NM = 150;
/** Wind positions on a long route at most: 3 calls per level with the alternate. */
const MAX_SAMPLED_POSITIONS = 59;

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Up to `count` points, evenly spread, first and last included. */
function spread(points: readonly RoutePoint[], count: number): RoutePoint[] {
  if (points.length <= count) return [...points];
  return Array.from({ length: count }, (_, index) => {
    const at = Math.round((index * (points.length - 1)) / (count - 1));
    return points[at];
  }).filter((point): point is RoutePoint => point !== undefined);
}

/** Positions every ~150 NM along the route, first and last included, at most 59. */
function sampleAlong(points: readonly RoutePoint[], lengthNm: number): WindsAloftPoint[] {
  const count = Math.min(MAX_SAMPLED_POSITIONS, Math.ceil(lengthNm / SAMPLE_SPACING_NM) + 1);
  return Array.from({ length: count }, (_, index) => {
    const { position, nearestIdentifier } = positionAlongRoute(
      points,
      (index * lengthNm) / (count - 1),
    );
    return { identifier: nearestIdentifier, ...position };
  });
}

/** The route's wind positions: up to 19 of its points when close enough, else samples every ~150 NM. */
export function windPositions(points: readonly RoutePoint[]): WindsAloftPoint[] {
  const lengthNm = routeLengthNm(points);
  const named = spread(points, MAX_ROUTE_POINTS);
  if (lengthNm > SAMPLE_SPACING_NM * Math.max(1, named.length - 1)) {
    return sampleAlong(points, lengthNm);
  }
  return named.map(({ identifier, latitude, longitude }) => ({ identifier, latitude, longitude }));
}

/** Levels fetched below the cruise level for the climb and descent, flight levels. */
const LOWER_WIND_LEVELS_FL = [50, 100, 180, 240, 300];

interface RouteContext {
  points: readonly RoutePoint[];
  altitudeFt: number;
  /** Step-climb levels (performance.cruiseSegments), feet. */
  stepAltitudesFt?: readonly number[];
  /** The alternate leg: its airport is a wind position and its level is fetched. */
  alternate: { latitude: number; longitude: number; altitudeFt: number } | undefined;
  time: string | undefined;
}

export const toFlightLevel = (altitudeFt: number) =>
  Math.min(530, Math.max(10, Math.round(altitudeFt / 100)));

/** The levels to fetch: standard levels below cruise, the cruise and step levels and the alternate's. */
function windLevelsFl({ altitudeFt, stepAltitudesFt = [], alternate }: RouteContext): number[] {
  const cruise = toFlightLevel(altitudeFt);
  const levels = [...LOWER_WIND_LEVELS_FL.filter((level) => level < cruise), cruise];
  levels.push(...stepAltitudesFt.map(toFlightLevel));
  if (alternate) levels.push(toFlightLevel(alternate.altitudeFt));
  return [...new Set(levels)].sort((first, second) => first - second);
}

async function windsAtLevel(route: RouteContext, flightLevel: number): Promise<WindLevel[]> {
  const positions = windPositions(route.points);
  if (route.alternate) positions.push({ identifier: "ALTN", ...route.alternate });
  const answered = [];
  // one call at a time: Open-Meteo refuses concurrent requests (HTTP 429)
  for (let start = 0; start < positions.length; start += WINDS_PER_CALL) {
    const points = positions.slice(start, start + WINDS_PER_CALL);
    const winds = await getWindsAloft({ points, flightLevel, timeUtc: route.time });
    answered.push(...winds.points);
  }
  return answered.map((point) => ({
    altitudeFt: flightLevel * 100,
    directionDeg: point.windDirectionDeg,
    speedKt: point.windSpeedKt,
    temperatureC: point.temperatureC,
    latitude: point.latitude,
    longitude: point.longitude,
  }));
}

/** GFS wind and temperature at each level along the route; still air with a note when none load. */
export async function windsOrNote(route: RouteContext, notes: string[]): Promise<WindLevel[]> {
  const winds: WindLevel[] = [];
  const failed: { level: string; reason: string }[] = [];
  // one level at a time: Open-Meteo refuses concurrent requests (HTTP 429)
  for (const level of windLevelsFl(route)) {
    try {
      winds.push(...(await windsAtLevel(route, level)));
    } catch (error) {
      failed.push({ level: `FL${String(level).padStart(3, "0")}`, reason: reasonOf(error) });
    }
  }
  if (winds.length === 0) {
    notes.push(
      `Winds aloft not available (${failed[0]?.reason ?? "no data"}): planned in still air.`,
    );
  } else if (failed.length > 0) {
    const list = failed.map(({ level, reason }) => `${level} (${reason})`).join("; ");
    notes.push(`Winds aloft missing at ${list}: the nearest level was used.`);
  }
  return winds;
}
