// One piece of the route flown: the phase's performance (climb, descent or the cruise step in force)
// at its TAS in the wind at the phase's altitude, giving heading, ground speed, time and fuel.

import { intermediatePoint, type GeoPoint } from "../../../utils/geodesy";
import type { Phase, Segment } from "./profile";
import type { NavLogPoint, WindLevel } from "./schema";
import { cruiseAt, type CruiseSegmentSpec, type CruiseStep } from "./steps";
import { levelsNear, windAt, windTriangle, type WindAt } from "./wind";

export interface PhaseSpec {
  tasKt: number;
  fuelFlowPph?: number;
}

export interface PlanSpec {
  points: readonly NavLogPoint[];
  cruiseAltitudeFt: number;
  cruise: PhaseSpec;
  climb?: PhaseSpec & { rateFpm: number; fromFt: number };
  descent?: PhaseSpec & { rateFpm: number; toFt: number };
  winds?: readonly WindLevel[];
  /** Step climbs and later cruise conditions, from route points on. */
  cruiseSegments?: readonly CruiseSegmentSpec[];
  start: { time: Date | null; fuelLbs: number | null };
  /** Date for the magnetic model. */
  date: Date;
}

export interface Flown {
  segment: Segment;
  /** The cruise altitude the phase climbs to, cruises at or descends from, feet. */
  levelFt: number;
  wind: WindAt | null;
  tasKt: number;
  trueHeadingDeg: number;
  groundSpeedKt: number;
  windComponentKt: number | null;
  eteMin: number;
  fuelLbs: number | null;
}

/** The phase's performance: climb, descent, or the cruise step in force. */
const phaseSpec = (spec: PlanSpec, phase: Phase, cruise: PhaseSpec): PhaseSpec =>
  (phase === "climb" ? spec.climb : phase === "descent" ? spec.descent : undefined) ?? cruise;

/** Altitude whose wind a phase uses: the middle of the climb or descent, else the cruise level. */
export function windAltitudeFt(spec: PlanSpec, phase: Phase, levelFt: number): number {
  if (phase === "climb" && spec.climb) return (spec.climb.fromFt + levelFt) / 2;
  if (phase === "descent" && spec.descent) return (spec.descent.toFt + levelFt) / 2;
  return levelFt;
}

/** Wind for a phase at `point` (the forecast position nearest it, when the levels carry positions). */
const windFor = (spec: PlanSpec, at: { phase: Phase; levelFt: number }, point: GeoPoint) =>
  spec.winds
    ? windAt(levelsNear(spec.winds, point), windAltitudeFt(spec, at.phase, at.levelFt))
    : null;

/**
 * Ground speed for the TOC / TOD search: the climb's wind near departure at the first cruise level,
 * the descent's near arrival from the last.
 */
export function groundSpeedKt(
  spec: PlanSpec & { finalAltitudeFt: number },
  phase: Phase,
  trackDeg: number,
): number {
  const isDescent = phase === "descent";
  const levelFt = isDescent ? spec.finalAltitudeFt : spec.cruiseAltitudeFt;
  const { tasKt } = phaseSpec(spec, phase, spec.cruise);
  const point = isDescent ? spec.points[spec.points.length - 1] : spec.points[0];
  const wind = point ? windFor(spec, { phase, levelFt }, point) : null;
  return wind ? windTriangle(trackDeg, tasKt, wind).groundSpeedKt : tasKt;
}

/** The cruise level a piece belongs to: climb to the first, descend from the last, else the step's. */
function levelOf(phase: Phase, step: CruiseStep, steps: readonly CruiseStep[]): number {
  if (phase === "climb") return steps[0]?.altitudeFt ?? step.altitudeFt;
  if (phase === "descent") return steps[steps.length - 1]?.altitudeFt ?? step.altitudeFt;
  return step.altitudeFt;
}

function fly(segment: Segment, spec: PlanSpec, at: { step: CruiseStep; levelFt: number }): Flown {
  const performance = phaseSpec(spec, segment.phase, at.step);
  const middle = intermediatePoint(segment.from, segment.to, 0.5);
  const wind = windFor(spec, { phase: segment.phase, levelFt: at.levelFt }, middle);
  const triangle = wind ? windTriangle(segment.trackDeg, performance.tasKt, wind) : null;
  const groundSpeed = triangle?.groundSpeedKt ?? performance.tasKt;
  const eteMin = (segment.distanceNm / groundSpeed) * 60;
  return {
    segment,
    levelFt: at.levelFt,
    wind,
    tasKt: performance.tasKt,
    trueHeadingDeg: triangle?.trueHeadingDeg ?? segment.trackDeg,
    groundSpeedKt: groundSpeed,
    windComponentKt: triangle?.windComponentKt ?? null,
    eteMin,
    fuelLbs: performance.fuelFlowPph === undefined ? null : (performance.fuelFlowPph * eteMin) / 60,
  };
}

/** Flies each piece with the cruise step in force where it starts. */
export function flySegments(
  segments: readonly Segment[],
  spec: PlanSpec,
  steps: readonly CruiseStep[],
) {
  let startNm = 0;
  return segments.map((segment) => {
    const step = cruiseAt(steps, startNm);
    startNm += segment.distanceNm;
    return fly(segment, spec, { step, levelFt: levelOf(segment.phase, step, steps) });
  });
}
