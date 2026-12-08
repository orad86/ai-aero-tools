import { distanceNm, initialBearingDeg, round } from "../../../utils/geodesy";
import { windComponents } from "../shared/wind";
import type { CalculateGlideRangeInput, GlideAirport } from "./schema";

/** Feet in one nautical mile. */
const FT_PER_NM = 6076.12;

export interface AirportReach {
  icao: string;
  name?: string;
  distanceNm: number;
  bearingDeg: number;
  elevationFt: number;
  longestRunwayFt?: number;
  isReachable: boolean;
  /** Glide range toward the airport minus its distance; negative when out of reach. */
  marginNm: number;
  /** Height above the field on arrival; null when the wind stops all progress toward it. */
  arrivalHeightFt: number | null;
  /** Wind component along the track to the airport, knots (negative = tailwind); null without wind. */
  headwindKt: number | null;
}

export interface GlideRangeResult {
  stillAirRangeNm: number;
  rangeWithWindNm: { intoWindNm: number; downwindNm: number; crosswindNm: number } | null;
  glideTimeMin: number | null;
  reachableAirports: AirportReach[];
  unreachableAirports: AirportReach[];
  nearestReachable?: AirportReach;
  explanation: string;
}

interface Wind {
  directionDeg: number;
  speedKt: number;
  tasKt: number;
}

/** Ground speed / TAS along a track. Time aloft is set by height and sink rate, not by the wind, so the wind scales the glide range by this factor. */
export function windFactor(wind: Wind, trackDeg: number): number {
  const components = windComponents({
    tasKt: wind.tasKt,
    trackDeg,
    windDirectionDeg: wind.directionDeg,
    windSpeedKt: wind.speedKt,
  });
  return components.groundSpeedKt / wind.tasKt;
}

function headwindKt(wind: Wind, trackDeg: number): number {
  return windComponents({
    tasKt: wind.tasKt,
    trackDeg,
    windDirectionDeg: wind.directionDeg,
    windSpeedKt: wind.speedKt,
  }).headwindKt;
}

function reachOf(input: CalculateGlideRangeInput, airport: GlideAirport, wind: Wind | null) {
  const distance = distanceNm(input, airport);
  const bearing = initialBearingDeg(input, airport);
  const factor = wind ? windFactor(wind, bearing) : 1;
  const heightAboveFieldFt = input.altitudeFt - airport.elevationFt;
  const rangeNm = (Math.max(0, heightAboveFieldFt) * input.glideRatio * factor) / FT_PER_NM;
  const heightLostFt = factor > 0 ? (distance * FT_PER_NM) / (input.glideRatio * factor) : null;
  const reach: AirportReach = {
    icao: airport.icao,
    name: airport.name,
    distanceNm: round(distance, 1),
    bearingDeg: round(bearing),
    elevationFt: airport.elevationFt,
    longestRunwayFt: airport.longestRunwayFt,
    isReachable: rangeNm >= distance,
    marginNm: round(rangeNm - distance, 1),
    arrivalHeightFt: heightLostFt === null ? null : round(heightAboveFieldFt - heightLostFt),
    headwindKt: wind ? round(headwindKt(wind, bearing)) : null,
  };
  return reach;
}

function windOf(input: CalculateGlideRangeInput): Wind | null {
  const { windDirectionDeg, windSpeedKt, bestGlideSpeedKt } = input;
  if (windDirectionDeg === undefined || !windSpeedKt || bestGlideSpeedKt === undefined) return null;
  return { directionDeg: windDirectionDeg, speedKt: windSpeedKt, tasKt: bestGlideSpeedKt };
}

/**
 * Engine-out glide: still-air range = height × glide ratio (FAA-H-8083-3C, Airplane Flying
 * Handbook, ch. 18 "Emergency Procedures", best glide). Range toward each airport uses the height
 * above that field and the wind triangle along the track to it.
 */
export function calculateGlideRange(input: CalculateGlideRangeInput): GlideRangeResult {
  const stillAirNm = (input.altitudeFt * input.glideRatio) / FT_PER_NM;
  const wind = windOf(input);
  const evaluated = input.airports
    .map((airport) => reachOf(input, airport, wind))
    .sort((first, second) => first.distanceNm - second.distanceNm);
  const reachable = evaluated.filter((airport) => airport.isReachable);
  const nearest = reachable[0];
  return {
    stillAirRangeNm: round(stillAirNm, 1),
    rangeWithWindNm: wind ? rangesWithWind(stillAirNm, wind) : null,
    glideTimeMin: input.bestGlideSpeedKt ? round((stillAirNm / input.bestGlideSpeedKt) * 60) : null,
    reachableAirports: reachable,
    unreachableAirports: evaluated.filter((airport) => !airport.isReachable),
    nearestReachable: nearest,
    explanation:
      `From ${String(input.altitudeFt)} ft at ${String(input.glideRatio)}:1 the still-air glide range is ` +
      `${stillAirNm.toFixed(1)} NM. ${String(reachable.length)} of ${String(evaluated.length)} airports are in reach.` +
      (nearest ? ` Nearest: ${nearest.icao} at ${String(nearest.distanceNm)} NM.` : ""),
  };
}

function rangesWithWind(stillAirNm: number, wind: Wind) {
  const into = wind.directionDeg;
  return {
    intoWindNm: round(stillAirNm * windFactor(wind, into), 1),
    downwindNm: round(stillAirNm * windFactor(wind, into + 180), 1),
    crosswindNm: round(stillAirNm * windFactor(wind, into + 90), 1),
  };
}
