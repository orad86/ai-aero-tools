// Runway directions, wind components and the aircraft lined up with each direction.

import { angleBetweenDeg, normalizeBearing, round } from "../../../utils/geodesy";
import type { Runway } from "../get-airport/awc-airport";
import type { TrafficAircraft } from "../shared/traffic";

export interface RunwayDirection {
  /** Ends sharing this direction, e.g. ["09L", "09R"]. */
  designators: string[];
  /** The designator's magnetic heading (designator × 10, ICAO Annex 14 §5.2.2). */
  magneticHeadingDeg: number;
  /** Magnetic heading + variation; the magnetic heading when the variation is unknown. */
  trueHeadingDeg: number;
}

/** Each runway end, grouped by designator number (parallel runways share a direction). */
export function runwayDirections(
  runways: readonly Runway[],
  variationDeg: number | null,
): RunwayDirection[] {
  const byNumber = new Map<number, string[]>();
  for (const designator of runways.flatMap((runway) => runway.designators)) {
    const number = Number.parseInt(designator, 10);
    if (number < 1 || number > 36) continue;
    byNumber.set(number, [...(byNumber.get(number) ?? []), designator]);
  }
  return [...byNumber.entries()]
    .sort(([first], [second]) => first - second)
    .map(([number, designators]) => ({
      designators: [...new Set(designators)].sort(),
      magneticHeadingDeg: number * 10,
      trueHeadingDeg: Math.round(normalizeBearing(number * 10 + (variationDeg ?? 0))),
    }));
}

export interface WindComponents {
  designators: string[];
  /** Positive headwind, negative tailwind, knots. */
  headwindKt: number;
  /** Absolute crosswind, knots. */
  crosswindKt: number;
}

/**
 * Head- and crosswind on each direction from the steady wind: headwind = V·cos θ, crosswind = V·sin θ,
 * θ the angle between the wind direction and the runway's true heading (the crosswind chart's trigonometry).
 * Strongest headwind first.
 */
export function windComponents(
  directions: readonly RunwayDirection[],
  wind: { directionDeg: number; speedKt: number },
): WindComponents[] {
  return directions
    .map((direction) => {
      const angle = ((wind.directionDeg - direction.trueHeadingDeg) * Math.PI) / 180;
      return {
        designators: direction.designators,
        headwindKt: round(wind.speedKt * Math.cos(angle), 1),
        crosswindKt: round(Math.abs(wind.speedKt * Math.sin(angle)), 1),
      };
    })
    .sort(
      (first, second) =>
        second.headwindKt - first.headwindKt || first.crosswindKt - second.crosswindKt,
    );
}

/** Aircraft further than this from the airport are not matched to a runway, NM. */
export const OBSERVATION_RADIUS_NM = 10;
const ARRIVAL_TRACK_TOLERANCE_DEG = 15;
const DEPARTURE_TRACK_TOLERANCE_DEG = 20;
/**
 * Largest distance from the line through the airport reference point along the runway heading, NM.
 * Thresholds of a large airport can lie 1-3 NM from its reference point, so a fixed angle from that
 * point would reject real arrivals; a lateral limit does not.
 */
const MAX_CROSS_TRACK_NM = 3;
/** Inside this distance of the reference point the aircraft's side of the airport is not checked, NM. */
const ON_AIRPORT_NM = 2;

export const ALIGNMENT_NOTE = `An arrival counts for a runway direction when it is descending within ${String(OBSERVATION_RADIUS_NM)} NM, its track within ${String(ARRIVAL_TRACK_TOLERANCE_DEG)}° of the runway heading, and it is on the approach side of the airport within ${String(MAX_CROSS_TRACK_NM)} NM of the extended centreline through the reference point (or within ${String(ON_AIRPORT_NM)} NM of it); a departure likewise when climbing, track within ${String(DEPARTURE_TRACK_TOLERANCE_DEG)}°, on the departure side.`;

export interface RunwayUse {
  designators: string[];
  trueHeadingDeg: number;
  aircraftCount: number;
  /** Callsign, else registration, else ICAO 24-bit address. */
  aircraft: string[];
}

function isAligned(
  item: TrafficAircraft,
  direction: RunwayDirection,
  phase: "arriving" | "departing",
): boolean {
  if (item.movement !== phase || item.trackDeg === null || item.distanceNm > OBSERVATION_RADIUS_NM)
    return false;
  const tolerance =
    phase === "arriving" ? ARRIVAL_TRACK_TOLERANCE_DEG : DEPARTURE_TRACK_TOLERANCE_DEG;
  if (angleBetweenDeg(item.trackDeg, direction.trueHeadingDeg) > tolerance) return false;
  if (item.distanceNm <= ON_AIRPORT_NM) return true;
  return isOnRunwaySide(
    item,
    phase === "arriving" ? direction.trueHeadingDeg + 180 : direction.trueHeadingDeg,
  );
}

/**
 * Ahead of the reference point along `sideDeg` and within MAX_CROSS_TRACK_NM of that line. Plane
 * geometry from distance and bearing, which inside the 10 NM observation radius is well under 0.1 NM off.
 */
function isOnRunwaySide(item: TrafficAircraft, sideDeg: number): boolean {
  const angle = ((item.bearingFromCenterDeg - sideDeg) * Math.PI) / 180;
  const alongNm = item.distanceNm * Math.cos(angle);
  const crossNm = Math.abs(item.distanceNm * Math.sin(angle));
  return alongNm > 0 && crossNm <= MAX_CROSS_TRACK_NM;
}

/** Directions with at least one aircraft landing (or taking off) on them, busiest first. */
export function observedUse(
  directions: readonly RunwayDirection[],
  aircraft: readonly TrafficAircraft[],
  phase: "arriving" | "departing",
): RunwayUse[] {
  return directions
    .map((direction) => {
      const matched = aircraft.filter((item) => isAligned(item, direction, phase));
      return {
        designators: direction.designators,
        trueHeadingDeg: direction.trueHeadingDeg,
        aircraftCount: matched.length,
        aircraft: matched.map((item) => item.callsign ?? item.registration ?? item.icao24),
      };
    })
    .filter((use) => use.aircraftCount > 0)
    .sort((first, second) => second.aircraftCount - first.aircraftCount);
}
