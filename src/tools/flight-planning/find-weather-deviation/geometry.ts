// Which hazards a route crosses, and the offset waypoints that keep clear of them.

import {
  destinationPoint,
  distanceNm,
  initialBearingDeg,
  intermediatePoint,
  trackOffsetsNm,
  type GeoPoint,
} from "../../../utils/geodesy";
import { legPairs } from "../shared/route";
import type { RoutePoint } from "../shared/schemas";
import type { HazardArea } from "./schema";

/** AC 00-24C (Thunderstorms): avoid a thunderstorm identified as severe by at least 20 NM. */
const SEVERE_THUNDERSTORM_CLEARANCE_NM = 20;

export interface HazardHit {
  hazard: HazardArea;
  legIndex: number;
  alongTrackNm: number;
  /** Signed cross-track distance of the hazard centre; positive = right of course. */
  crossTrackNm: number;
  clearanceNm: number;
}

export function clearanceFor(hazard: HazardArea, clearanceNm: number): number {
  const isSevereStorm =
    hazard.hazardType === "convection" &&
    (hazard.severity === "severe" || hazard.severity === "extreme");
  return isSevereStorm ? Math.max(clearanceNm, SEVERE_THUNDERSTORM_CLEARANCE_NM) : clearanceNm;
}

export function coversLevel(hazard: HazardArea, level: number): boolean {
  return level >= (hazard.minFlightLevel ?? 0) && level <= (hazard.maxFlightLevel ?? 600);
}

/** The first leg whose closest approach to the hazard centre is inside radius + clearance. */
export function hitOf(
  route: readonly RoutePoint[],
  hazard: HazardArea,
  clearanceNm: number,
): HazardHit | null {
  const clearance = clearanceFor(hazard, clearanceNm);
  for (const [legIndex, [from, to]] of legPairs(route).entries()) {
    const { crossTrackNm, alongTrackNm } = trackOffsetsNm(hazard, from, to);
    const legNm = distanceNm(from, to);
    const closest =
      alongTrackNm < 0
        ? distanceNm(hazard, from)
        : alongTrackNm > legNm
          ? distanceNm(hazard, to)
          : Math.abs(crossTrackNm);
    if (closest < hazard.radiusNm + clearance)
      return { hazard, legIndex, alongTrackNm, crossTrackNm, clearanceNm: clearance };
  }
  return null;
}

/**
 * Two waypoints parallel to the leg, abeam the hazard ± (radius + clearance) along track, offset to
 * the side away from the centre so the whole detour stays radius + clearance from it.
 */
export function offsetWaypoints(from: GeoPoint, to: GeoPoint, hit: HazardHit) {
  const legNm = distanceNm(from, to);
  const reach = hit.hazard.radiusNm + hit.clearanceNm;
  const side = hit.crossTrackNm > 0 ? "left" : "right";
  const offsetNm = reach - Math.abs(hit.crossTrackNm);
  const waypoint = (alongNm: number) => {
    const fraction = Math.min(1, Math.max(0, alongNm / legNm));
    const onTrack = intermediatePoint(from, to, fraction);
    const course = initialBearingDeg(onTrack, to) || initialBearingDeg(from, to);
    return destinationPoint(onTrack, course + (side === "left" ? -90 : 90), offsetNm);
  };
  return {
    side,
    offsetNm,
    points: [waypoint(hit.alongTrackNm - reach), waypoint(hit.alongTrackNm + reach)] as const,
  } as const;
}
