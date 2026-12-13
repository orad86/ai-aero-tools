// Equal-time point (ETP) between two diversion airports off the route: the point along the route
// from which flying direct to either takes the same time, at the scenario's ground speed toward
// each. Found by stepping along the route until the time difference changes sign, then bisecting.

import { distanceNm, round, type GeoPoint } from "../../../utils/geodesy";
import { positionAlongRoute, routeLengthNm, type PositionOnRoute } from "../shared/route";
import type { CalculatePetInput } from "./schema";

type RoutePoint = CalculatePetInput["routePoints"][number];

export interface Airport extends GeoPoint {
  identifier: string;
}

export interface Scenario {
  name: string;
  /** Ground speed toward the next airport (onward), knots. */
  groundSpeedOnwardKt: number;
  /** Ground speed toward the previous airport (back), knots. */
  groundSpeedBackKt: number;
  fuelFlowPph?: number;
}

export interface EtpScenario {
  name: string;
  position: GeoPoint;
  nearestIdentifier?: string;
  distanceFromDepartureNm: number;
  /** Direct to the previous airport, NM. */
  distanceBackNm: number;
  /** Direct to the next airport, NM. */
  distanceOnwardNm: number;
  /** To either airport, minutes. */
  timeMin: number;
  /** Time × fuel flow, lbs; null without a fuel flow. */
  fuelLbs: number | null;
}

/** Steps along the route when looking for the sign change. */
const STEPS = 400;
const BISECTIONS = 40;

interface Search {
  points: readonly RoutePoint[];
  pair: { back: Airport; onward: Airport };
  scenario: Scenario;
}

/** Time to `back` minus time to `onward` from `atNm` along the route, minutes. */
function timeDifferenceMin({ points, pair, scenario }: Search, atNm: number): number {
  const { position } = positionAlongRoute(points, atNm);
  return (
    (distanceNm(position, pair.back) / scenario.groundSpeedBackKt -
      distanceNm(position, pair.onward) / scenario.groundSpeedOnwardKt) *
    60
  );
}

/** Narrows [from, to], negative at `from` and not at `to`, to the sign change. */
function bisect(difference: (atNm: number) => number, from: number, to: number): number {
  let [low, high] = [from, to];
  for (let pass = 0; pass < BISECTIONS; pass += 1) {
    const middle = (low + high) / 2;
    if (difference(middle) < 0) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Distance along the route of the first point where the time difference turns non-negative. */
function crossingNm(difference: (atNm: number) => number, totalNm: number): number | null {
  if (difference(0) >= 0) return null;
  const step = totalNm / STEPS;
  for (let index = 1; index <= STEPS; index += 1) {
    if (difference(index * step) >= 0) return bisect(difference, (index - 1) * step, index * step);
  }
  return null;
}

function scenarioAt(
  found: PositionOnRoute & { atNm: number },
  pair: { back: Airport; onward: Airport },
  scenario: Scenario,
): EtpScenario {
  const backNm = distanceNm(found.position, pair.back);
  const timeMin = (backNm / scenario.groundSpeedBackKt) * 60;
  return {
    name: scenario.name,
    position: found.position,
    nearestIdentifier: found.nearestIdentifier,
    distanceFromDepartureNm: round(found.atNm, 1),
    distanceBackNm: round(backNm, 1),
    distanceOnwardNm: round(distanceNm(found.position, pair.onward), 1),
    timeMin: round(timeMin),
    fuelLbs:
      scenario.fuelFlowPph === undefined ? null : round((timeMin / 60) * scenario.fuelFlowPph),
  };
}

/** No ETP: one airport is nearer in time all along the route, so the other adds nothing there. */
function noCrossing(pair: { back: Airport; onward: Airport }, isBackNearer: boolean, name: string) {
  const [nearer, farther] = isBackNearer ? [pair.back, pair.onward] : [pair.onward, pair.back];
  return new Error(
    `No equal-time point between ${pair.back.identifier} and ${pair.onward.identifier} (${name}): ${nearer.identifier} is nearer in time all along the route. ` +
      `Leave ${farther.identifier} out, or give the alternates in route order, each pair on either side of a part of the route.`,
  );
}

/** The ETP between `back` and `onward` for one scenario. Throws when the route has none. */
export function equalTimePoint(
  points: readonly RoutePoint[],
  pair: { back: Airport; onward: Airport },
  scenario: Scenario,
): EtpScenario {
  const totalNm = routeLengthNm(points);
  const search = { points, pair, scenario };
  const atNm = crossingNm((distance) => timeDifferenceMin(search, distance), totalNm);
  if (atNm === null) throw noCrossing(pair, timeDifferenceMin(search, 0) < 0, scenario.name);
  return scenarioAt({ ...positionAlongRoute(points, atNm), atNm }, pair, scenario);
}
