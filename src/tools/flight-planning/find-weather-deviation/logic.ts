import { distanceNm, round } from "../../../utils/geodesy";
import { routeLengthNm } from "../shared/route";
import type { RoutePoint } from "../shared/schemas";
import { coversLevel, hitOf, offsetWaypoints, type HazardHit } from "./geometry";
import type { FindWeatherDeviationInput } from "./schema";

export interface DeviationPoint {
  latitude: number;
  longitude: number;
  identifier?: string;
  isDeviation: boolean;
  deviationSide?: "left" | "right";
}

export interface WeatherDeviationResult {
  isDeviationRequired: boolean;
  suggestedRoute: DeviationPoint[];
  lateralDeviationNm: number;
  additionalDistanceNm: number;
  additionalTimeMin: number | null;
  direction: "left" | "right" | "both" | "none";
  altitudeOption: { flightLevel: number; reason: string } | null;
  avoidedHazards: {
    hazardType: string;
    severity: string;
    description?: string;
    deviationSide: "left" | "right";
    offsetNm: number;
  }[];
  unavoidableHazards: {
    hazardType: string;
    severity: string;
    requiredDeviationNm: number;
    reason: string;
  }[];
  explanation: string;
}

/** The flight level nearest the cruise level, inside the allowed band, that no crossing hazard covers. */
function altitudeOption(input: FindWeatherDeviationInput, hits: HazardHit[]) {
  if (hits.length === 0 || input.minFlightLevel === undefined || input.maxFlightLevel === undefined)
    return null;
  const levels: number[] = [];
  for (let level = input.minFlightLevel; level <= input.maxFlightLevel; level += 10)
    levels.push(level);
  const clear = levels
    .filter((level) => hits.every((hit) => !coversLevel(hit.hazard, level)))
    .sort(
      (first, second) =>
        Math.abs(first - input.cruiseFlightLevel) - Math.abs(second - input.cruiseFlightLevel),
    );
  const best = clear[0];
  if (best === undefined || best === input.cruiseFlightLevel) return null;
  return {
    flightLevel: best,
    reason: `FL${String(best).padStart(3, "0")} is clear of every hazard on the route.`,
  };
}

function buildRoute(route: readonly RoutePoint[], avoidable: HazardHit[]) {
  const suggested: DeviationPoint[] = [];
  const avoided: WeatherDeviationResult["avoidedHazards"] = [];
  route.forEach((point, index) => {
    suggested.push({ ...point, isDeviation: false });
    const next = route[index + 1];
    if (!next) return;
    const onLeg = avoidable
      .filter((hit) => hit.legIndex === index)
      .sort((first, second) => first.alongTrackNm - second.alongTrackNm);
    onLeg.forEach((hit, order) => {
      const detour = offsetWaypoints(point, next, hit);
      detour.points.forEach((waypoint, part) =>
        suggested.push({
          ...waypoint,
          identifier: `DEV${String(index + 1)}${String.fromCharCode(65 + order * 2 + part)}`,
          isDeviation: true,
          deviationSide: detour.side,
        }),
      );
      avoided.push({
        hazardType: hit.hazard.hazardType,
        severity: hit.hazard.severity,
        description: hit.hazard.description,
        deviationSide: detour.side,
        offsetNm: round(detour.offsetNm),
      });
    });
  });
  return { suggested, avoided };
}

/**
 * Lateral deviations around circular hazards at the cruise level, with an altitude alternative
 * when a band of usable levels is given. A planning sketch: check the result against airspace and ATC.
 */
export function findWeatherDeviation(input: FindWeatherDeviationInput): WeatherDeviationResult {
  const hits = input.hazards
    .filter((hazard) => coversLevel(hazard, input.cruiseFlightLevel))
    .flatMap((hazard) => hitOf(input.routePoints, hazard, input.clearanceNm) ?? []);
  const required = (hit: HazardHit) =>
    hit.hazard.radiusNm + hit.clearanceNm - Math.abs(hit.crossTrackNm);
  // A hazard over a route point (turn point or end) cannot be skirted by a parallel offset on one leg.
  const coversRoutePoint = (hit: HazardHit) =>
    input.routePoints.some(
      (point) => distanceNm(hit.hazard, point) < hit.hazard.radiusNm + hit.clearanceNm,
    );
  const avoidable = hits.filter(
    (hit) => required(hit) <= input.maxDeviationNm && !coversRoutePoint(hit),
  );
  const { suggested, avoided } = buildRoute(input.routePoints, avoidable);
  const extraNm = routeLengthNm(suggested) - routeLengthNm(input.routePoints);
  const sides = new Set(avoided.map((hazard) => hazard.deviationSide));
  const unavoidable = hits.filter((hit) => !avoidable.includes(hit));
  return {
    isDeviationRequired: hits.length > 0,
    suggestedRoute: suggested,
    lateralDeviationNm: round(Math.max(0, ...avoided.map((hazard) => hazard.offsetNm))),
    additionalDistanceNm: round(extraNm, 1),
    additionalTimeMin: input.groundSpeedKt ? round((extraNm / input.groundSpeedKt) * 60) : null,
    direction: sides.size === 0 ? "none" : sides.size === 2 ? "both" : ([...sides][0] ?? "none"),
    altitudeOption: altitudeOption(input, hits),
    avoidedHazards: avoided,
    unavoidableHazards: unavoidable.map((hit) => ({
      hazardType: hit.hazard.hazardType,
      severity: hit.hazard.severity,
      requiredDeviationNm: round(required(hit)),
      reason: coversRoutePoint(hit)
        ? "Covers a route point: re-plan the route or the level"
        : `Needs more than ${String(input.maxDeviationNm)} NM of lateral deviation`,
    })),
    explanation:
      hits.length === 0
        ? "No hazard lies on the route at the cruise level."
        : `${String(avoided.length)} of ${String(hits.length)} hazards avoided laterally, +${extraNm.toFixed(1)} NM.` +
          (unavoidable.length > 0
            ? ` ${String(unavoidable.length)} cannot be avoided laterally (see unavoidableHazards).`
            : ""),
  };
}
