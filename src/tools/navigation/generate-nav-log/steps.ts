// Cruise segments (step climbs): from a route point on, the aircraft cruises at a new altitude, TAS or
// fuel flow. Each figure left out keeps the previous segment's. A level change is taken as instant at
// the point: the fuel of the step climb itself is not planned, and the notes say so.

import type { ProfileCuts, RouteLeg } from "./profile";

/** A cruise segment as given: from the route point at `pointIndex` on. */
export interface CruiseSegmentSpec {
  pointIndex: number;
  altitudeFt?: number;
  tasKt?: number;
  fuelFlowPph?: number;
}

/** The cruise in force from `atNm` along the route. */
export interface CruiseStep {
  atNm: number;
  identifier: string;
  altitudeFt: number;
  tasKt: number;
  fuelFlowPph?: number;
}

/** Below this, nm, a segment start is taken to fall on the point itself. */
const TOLERANCE_NM = 1e-6;

/** Where each route point lies along `legs`, nm from the first, and its identifier. */
function pointsAlong(legs: readonly RouteLeg[]): { atNm: number; identifier: string }[] {
  let atNm = 0;
  const points = [{ atNm, identifier: legs[0]?.from.identifier ?? "" }];
  for (const leg of legs) {
    atNm += leg.distanceNm;
    points.push({ atNm, identifier: leg.to.identifier });
  }
  return points;
}

/** The cruise steps along `legs`: the initial cruise from the start, then each segment's. */
export function cruiseStepsAlong(
  legs: readonly RouteLeg[],
  first: Omit<CruiseStep, "atNm" | "identifier">,
  segments: readonly CruiseSegmentSpec[],
): CruiseStep[] {
  const points = pointsAlong(legs);
  let previous: CruiseStep = { ...first, atNm: 0, identifier: points[0]?.identifier ?? "" };
  const steps = [previous];
  for (const segment of segments) {
    const start = points[segment.pointIndex] ?? { atNm: 0, identifier: "" };
    previous = {
      ...start,
      altitudeFt: segment.altitudeFt ?? previous.altitudeFt,
      tasKt: segment.tasKt ?? previous.tasKt,
      fuelFlowPph: segment.fuelFlowPph ?? previous.fuelFlowPph,
    };
    steps.push(previous);
  }
  return steps;
}

/** The step in force at `atNm`. */
export function cruiseAt(steps: readonly CruiseStep[], atNm: number): CruiseStep {
  const found = [...steps].reverse().find((step) => step.atNm <= atNm + TOLERANCE_NM) ?? steps[0];
  if (!found) throw new Error("No cruise given.");
  return found;
}

/** Each segment must start in the cruise: after top of climb and before top of descent. */
export function checkStepsInCruise(steps: readonly CruiseStep[], cuts: ProfileCuts): void {
  for (const step of steps.slice(1)) {
    const at = `cruiseSegments: ${step.identifier}`;
    if (cuts.tocNm !== null && step.atNm < cuts.tocNm - TOLERANCE_NM)
      throw new Error(
        `${at} is in the climb (top of climb ${cuts.tocNm.toFixed(1)} nm along the route); start the segment at a later point.`,
      );
    if (cuts.todNm !== null && step.atNm > cuts.todNm + TOLERANCE_NM)
      throw new Error(
        `${at} is past top of descent (${cuts.todNm.toFixed(1)} nm along the route); start the segment at an earlier point.`,
      );
  }
}
