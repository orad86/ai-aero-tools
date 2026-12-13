// Route legs as the navigation tools report them: great-circle distance and initial true course
// (Aviation Formulary, src/utils/geodesy.ts), and the magnetic course from the WMM2025 variation at
// the leg's midpoint (magnetic = true − variation, east positive).

import {
  distanceNm,
  initialBearingDeg,
  intermediatePoint,
  round,
  type GeoPoint,
} from "../../../utils/geodesy";
import {
  MAGNETIC_MODEL,
  isModelValidAt,
  magneticField,
  toMagneticDeg,
} from "../../../utils/magnetic/wmm";

/** NOAA's WMM blackout zone: below this horizontal field strength a compass is unreliable. */
const BLACKOUT_HORIZONTAL_NT = 2000;

export interface RoutePoint extends GeoPoint {
  identifier: string;
}

export interface RouteLegOutput {
  from: string;
  to: string;
  /** Airway identifier, "CVFR" for a published Israeli VFR corridor, or "DCT" for a direct leg. */
  via: string;
  /** Distance flown: along the corridor for CVFR legs, great circle otherwise. */
  distanceNm: number;
  /** Initial great-circle course, degrees true, 001-360. */
  trueCourseDeg: number;
  /** Variation at the leg midpoint, degrees, east positive; null outside WMM2025's validity. */
  magneticVariationDeg: number | null;
  magneticCourseDeg: number | null;
}

/**
 * Variation at a point (east positive, 0.1°), or null when WMM2025 does not cover the date or the
 * point is in the WMM blackout zone near a magnetic pole.
 */
export function variationAt(point: GeoPoint, date: Date): number | null {
  if (!isModelValidAt(date)) return null;
  const field = magneticField({ ...point, date });
  return field.horizontalNt < BLACKOUT_HORIZONTAL_NT
    ? null
    : Math.round(field.declinationDeg * 10) / 10;
}

/** A true course as pilots write it: whole degrees, 001-360. */
export function wholeCourseDeg(degrees: number): number {
  const rounded = Math.round(((degrees % 360) + 360) % 360) % 360;
  return rounded === 0 ? 360 : rounded;
}

/** One leg. `alongNm` replaces the great-circle distance when the leg follows a corridor. */
export function routeLeg(
  ends: { from: RoutePoint; to: RoutePoint },
  via: { name: string; alongNm?: number },
  date: Date,
): RouteLegOutput {
  const { from, to } = ends;
  const trueCourse = initialBearingDeg(from, to);
  const variation = variationAt(intermediatePoint(from, to, 0.5), date);
  return {
    from: from.identifier,
    to: to.identifier,
    via: via.name,
    distanceNm: round(via.alongNm ?? distanceNm(from, to), 1),
    trueCourseDeg: wholeCourseDeg(trueCourse),
    magneticVariationDeg: variation,
    magneticCourseDeg: variation === null ? null : toMagneticDeg(trueCourse, variation),
  };
}

/** Sum of leg distances, to 0.1 nm. */
export const totalDistanceNm = (legs: readonly RouteLegOutput[]): number =>
  round(
    legs.reduce((sum, leg) => sum + leg.distanceNm, 0),
    1,
  );

/** Notes about magnetic values, for a route's `notes`. */
export function magneticNotes(date: Date, legs: readonly RouteLegOutput[] = []): string[] {
  if (!isModelValidAt(date))
    return [`Magnetic values are null: ${MAGNETIC_MODEL} covers 2025.0-2030.0 only.`];
  return legs.some((leg) => leg.magneticVariationDeg === null)
    ? [
        "Magnetic values are null on legs near a magnetic pole (WMM blackout zone: horizontal field below 2,000 nT, compass unreliable). Use true courses there.",
      ]
    : [];
}

export { MAGNETIC_MODEL };

/**
 * Route in ICAO flight-plan form (Doc 4444, Appendix 2, Item 15): point, then the airway or DCT to the
 * next point, listing a point only where the airway changes. Starts and ends with the route's ends.
 */
export function icaoRouteString(legs: readonly RouteLegOutput[]): string {
  const first = legs[0];
  if (!first) return "";
  const parts = [first.from];
  legs.forEach((leg, index) => {
    const continues = leg.via !== "DCT" && legs[index + 1]?.via === leg.via;
    if (!continues) parts.push(leg.via, leg.to);
  });
  return parts.join(" ");
}
