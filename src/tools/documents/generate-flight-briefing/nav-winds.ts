// Winds and temperatures for the briefing's nav log: GFS (get_winds_aloft's source) for up to 20 points
// of the route, plus the alternate airport, at standard levels below the cruise level, the cruise
// level and the alternate's level. The nav log interpolates between levels at each position.

import type { WindLevel } from "../../navigation/generate-nav-log/schema";
import type { RoutePoint } from "../../navigation/shared/route-string";
import { getWindsAloft } from "../../weather/get-winds-aloft/logic";

/** get_winds_aloft takes at most this many points. */
const MAX_WIND_POINTS = 20;

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Up to `count` points, evenly spread, first and last included. */
function spread(points: readonly RoutePoint[], count: number): RoutePoint[] {
  if (points.length <= count) return [...points];
  return Array.from({ length: count }, (_, index) => {
    const at = Math.round((index * (points.length - 1)) / (count - 1));
    return points[at];
  }).filter((point): point is RoutePoint => point !== undefined);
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
  const points = spread(route.points, MAX_WIND_POINTS - 1).map(
    ({ identifier, latitude, longitude }) => ({ identifier, latitude, longitude }),
  );
  if (route.alternate) points.push({ identifier: "ALTN", ...route.alternate });
  const winds = await getWindsAloft({ points, flightLevel, timeUtc: route.time });
  return winds.points.map((point) => ({
    altitudeFt: flightLevel * 100,
    directionDeg: point.windDirectionDeg,
    speedKt: point.windSpeedKt,
    temperatureC: point.temperatureC,
    latitude: point.latitude,
    longitude: point.longitude,
  }));
}

/** GFS wind and temperature at each level for up to 20 points; still air with a note when none load. */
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
