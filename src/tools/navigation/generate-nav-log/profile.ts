// Vertical profile: where the climb ends (top of climb, TOC) and the descent starts (top of descent,
// TOD), found by flying the route at the phase's ground speed for the time the climb or descent takes
// (altitude change ÷ rate), then the route cut there into climb, cruise and descent segments.

import {
  distanceNm,
  initialBearingDeg,
  intermediatePoint,
  type GeoPoint,
} from "../../../utils/geodesy";
import type { NavLogPoint } from "./schema";

export type Phase = "climb" | "cruise" | "descent";

export interface RouteLeg {
  from: NavLogPoint;
  to: NavLogPoint;
  via: string;
  distanceNm: number;
  trackDeg: number;
}

export interface Segment extends RouteLeg {
  phase: Phase;
}

export interface ProfileSpec {
  cruiseAltitudeFt: number;
  /** The altitude the descent starts from, when step climbs end elsewhere; default cruiseAltitudeFt. */
  finalAltitudeFt?: number;
  climb?: { rateFpm: number; fromFt: number };
  descent?: { rateFpm: number; toFt: number };
}

/** Distance along the route of TOC and TOD, nautical miles; null when that phase is not planned. */
export interface ProfileCuts {
  tocNm: number | null;
  todNm: number | null;
}

/** Ground speed of a phase on a track, knots. */
export type GroundSpeedFor = (phase: Phase, trackDeg: number) => number;

/** Below this, nm, a cut at TOC or TOD is taken to fall on the waypoint itself. */
const CUT_TOLERANCE_NM = 1e-6;

/**
 * Track at the middle of the great circle from `from` to `to`, degrees true: the track of a piece
 * flown as a whole. On a long leg it differs from the initial course, which the wind triangle must
 * not use for the far end of the leg.
 */
export function meanTrackDeg(from: GeoPoint, to: GeoPoint): number {
  if (distanceNm(from, to) === 0) return 0;
  return initialBearingDeg(intermediatePoint(from, to, 0.5), to);
}

/** Track of the part of `leg` between the fractions `start` and `end`. */
const portionTrackDeg = (leg: RouteLeg, start: number, end: number): number =>
  meanTrackDeg(
    intermediatePoint(leg.from, leg.to, start),
    intermediatePoint(leg.from, leg.to, end),
  );

/** Great-circle legs between consecutive points; a point's `via` names the leg that reaches it. */
export function routeLegs(points: readonly NavLogPoint[]): RouteLeg[] {
  const legs: RouteLeg[] = [];
  points.forEach((to, index) => {
    const from = points[index - 1];
    if (!from) return;
    const distance = distanceNm(from, to);
    legs.push({
      from,
      to,
      via: to.via ?? "DCT",
      distanceNm: distance,
      trackDeg: meanTrackDeg(from, to),
    });
  });
  return legs;
}

interface Walk {
  speedOn: (trackDeg: number) => number;
  /** True to fly the legs from their ends backwards in time (a descent found from the destination). */
  fromEnd: boolean;
}

/** Fraction of `leg` flown in `minutes`, with the ground speed on the track of the part flown. */
function partOfLeg(leg: RouteLeg, minutes: number, walk: Walk): number {
  let fraction = 0.5;
  for (let pass = 0; pass < 4; pass += 1) {
    const [start, end] = walk.fromEnd ? [1 - fraction, 1] : [0, fraction];
    const speed = walk.speedOn(portionTrackDeg(leg, start, end));
    fraction = Math.min(1, (speed * minutes) / 60 / leg.distanceNm);
  }
  return fraction;
}

/** Distance flown in `minutes` along `legs` (in walking order), or null when the legs end first. */
function distanceInTime(legs: readonly RouteLeg[], minutes: number, walk: Walk): number | null {
  let covered = 0;
  let remaining = minutes;
  for (const leg of legs) {
    const legMinutes = (leg.distanceNm / walk.speedOn(leg.trackDeg)) * 60;
    if (legMinutes >= remaining) return covered + partOfLeg(leg, remaining, walk) * leg.distanceNm;
    covered += leg.distanceNm;
    remaining -= legMinutes;
  }
  return null;
}

function tooShort(spec: ProfileSpec, totalNm: number): Error {
  const phases = [spec.climb ? "climb to" : "", spec.descent ? "descend from" : ""]
    .filter((phase) => phase !== "")
    .join(" and ");
  return new Error(
    `The route (${totalNm.toFixed(1)} nm) is too short to ${phases} ${String(spec.cruiseAltitudeFt)} ft at the given rates. Lower cruiseAltitudeFt or check the climb and descent rates.`,
  );
}

function checkAltitudes(spec: ProfileSpec): void {
  const lowest = Math.max(spec.climb?.fromFt ?? -Infinity, spec.descent?.toFt ?? -Infinity);
  if (Math.min(spec.cruiseAltitudeFt, spec.finalAltitudeFt ?? Infinity) <= lowest) {
    throw new Error(
      `cruiseAltitudeFt (${String(spec.cruiseAltitudeFt)}) must be above the departure and destination elevations (${String(lowest)} ft).`,
    );
  }
}

/** Distance from departure to TOC, or null when no climb is planned. */
function climbDistanceNm(legs: readonly RouteLeg[], spec: ProfileSpec, speedFor: GroundSpeedFor) {
  const { climb } = spec;
  if (!climb) return null;
  const minutes = (spec.cruiseAltitudeFt - climb.fromFt) / climb.rateFpm;
  const walk: Walk = { speedOn: (track) => speedFor("climb", track), fromEnd: false };
  return distanceInTime(legs, minutes, walk) ?? Infinity;
}

/** Distance from TOD to the destination, or null when no descent is planned. */
function descentDistanceNm(legs: readonly RouteLeg[], spec: ProfileSpec, speedFor: GroundSpeedFor) {
  const { descent } = spec;
  if (!descent) return null;
  const minutes =
    ((spec.finalAltitudeFt ?? spec.cruiseAltitudeFt) - descent.toFt) / descent.rateFpm;
  const walk: Walk = { speedOn: (track) => speedFor("descent", track), fromEnd: true };
  return distanceInTime([...legs].reverse(), minutes, walk) ?? Infinity;
}

/** TOC and TOD along `legs`. Throws when the route cannot fit the climb and the descent. */
export function topOfClimbAndDescent(
  legs: readonly RouteLeg[],
  spec: ProfileSpec,
  speedFor: GroundSpeedFor,
): ProfileCuts {
  checkAltitudes(spec);
  const totalNm = legs.reduce((sum, leg) => sum + leg.distanceNm, 0);
  const tocNm = climbDistanceNm(legs, spec, speedFor);
  const descentNm = descentDistanceNm(legs, spec, speedFor);
  const todNm = descentNm === null ? null : totalNm - descentNm;
  if ((tocNm ?? 0) > (todNm ?? totalNm)) throw tooShort(spec, totalNm);
  return { tocNm, todNm };
}

/** The point `atNm` nm along the route; clamped to its ends. */
export function pointAlong(legs: readonly RouteLeg[], atNm: number): GeoPoint {
  let startNm = 0;
  for (const leg of legs) {
    if (startNm + leg.distanceNm >= atNm && leg.distanceNm > 0) {
      return pointOnLeg(leg, { atNm: Math.max(atNm, startNm), name: "" }, startNm);
    }
    startNm += leg.distanceNm;
  }
  const last = legs[legs.length - 1];
  if (!last) throw new Error("A route needs at least two points.");
  return last.to;
}

function phaseAt(distance: number, cuts: ProfileCuts): Phase {
  if (cuts.tocNm !== null && distance < cuts.tocNm) return "climb";
  if (cuts.todNm !== null && distance > cuts.todNm) return "descent";
  return "cruise";
}

/** The point named `cut.name`, `cut.atNm` nm along the route, on `leg` (which starts at `startNm`). */
function pointOnLeg(leg: RouteLeg, cut: { atNm: number; name: string }, startNm: number) {
  const fraction = (cut.atNm - startNm) / leg.distanceNm;
  const position: GeoPoint = intermediatePoint(leg.from, leg.to, fraction);
  return { identifier: cut.name, ...position };
}

/** The legs cut at TOC and TOD, each piece tagged with its phase. */
export function segmentsOf(legs: readonly RouteLeg[], cuts: ProfileCuts): Segment[] {
  const marks = [
    { atNm: cuts.tocNm, name: "TOC" },
    { atNm: cuts.todNm, name: "TOD" },
  ].flatMap(({ atNm, name }) => (atNm === null ? [] : [{ atNm, name }]));
  const segments: Segment[] = [];
  let startNm = 0;
  for (const leg of legs) {
    const endNm = startNm + leg.distanceNm;
    let from: NavLogPoint = leg.from;
    let fromNm = startNm;
    const inside = (atNm: number) =>
      atNm > startNm + CUT_TOLERANCE_NM && atNm < endNm - CUT_TOLERANCE_NM;
    for (const mark of marks.filter((item) => inside(item.atNm))) {
      const to = pointOnLeg(leg, mark, startNm);
      const phase = phaseAt((fromNm + mark.atNm) / 2, cuts);
      segments.push(piece({ ...leg, from, to }, mark.atNm - fromNm, phase));
      from = to;
      fromNm = mark.atNm;
    }
    segments.push(piece({ ...leg, from }, endNm - fromNm, phaseAt((fromNm + endNm) / 2, cuts)));
    startNm = endNm;
  }
  return segments;
}

function piece(leg: RouteLeg, length: number, phase: Phase): Segment {
  const trackDeg = length === 0 ? leg.trackDeg : meanTrackDeg(leg.from, leg.to);
  return { ...leg, distanceNm: length, trackDeg, phase };
}
