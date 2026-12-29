// Where a NOTAM applies: its distance from a point and its levels, from the Q-line, F) / G) and the
// E) text. Each answer is null, or unlimited, when the NOTAM doesn't say.

import { distanceNm, type GeoPoint } from "../geodesy";
import { distanceToAreaNm } from "../weather/sigmets";
import { parseQLine, type AltBound, type GeoPoint as LatLon, type NotamGeo } from "./notam-parser";

const FEET_PER_METRE = 3.28084;
/** Q-line values that mean "no radius given" (the whole FIR) and "no upper limit". */
const NO_RADIUS = 999;
const NO_UPPER_FL = 999;

const toPoint = ({ lat, lon }: LatLon): GeoPoint => ({ latitude: lat, longitude: lon });

/** Distance from a point to the nearest part of the NOTAM's area, NM; 0 inside it. */
export type DistanceToNotam = (point: GeoPoint) => number;

/** Null when the NOTAM gives no usable position: no Q-line, or a radius of 0 or 999. */
export function distanceToNotam(geo: NotamGeo | null): DistanceToNotam | null {
  if (!geo || geo.radiusNm <= 0 || geo.radiusNm >= NO_RADIUS) return null;
  const circles = [
    { center: geo.center, radiusNm: geo.radiusNm },
    ...(geo.extraCircles ?? []),
    ...(geo.extraPoints ?? []).map((center) => ({ center, radiusNm: 0 })),
  ].map(({ center, radiusNm }) => ({ center: toPoint(center), radiusNm }));
  const polygon = geo.polygon?.map(toPoint);
  return (point) =>
    Math.min(
      ...circles.map(({ center, radiusNm }) => Math.max(0, distanceNm(point, center) - radiusNm)),
      polygon ? distanceToAreaNm(point, polygon) : Infinity,
    );
}

const feetOf = ({ value, unit }: AltBound): number => {
  if (unit === "FL") return value * 100;
  return unit === "M" ? value * FEET_PER_METRE : value;
};

/** An upper limit above ground says little about the altitude without the terrain, so it is not used. */
const upperFeet = (bound: AltBound | undefined): number | null =>
  bound && bound.ref !== "AGL" ? feetOf(bound) : null;

/** The Q-line's levels, which stand in for a missing F) or G). */
function qLineFeet(text: string): { lowest: number; highest: number } {
  const { lowerFl = 0, upperFl = 0 } = parseQLine(text) ?? {};
  const isLimited = upperFl > 0 && upperFl < NO_UPPER_FL;
  return { lowest: lowerFl * 100, highest: isLimited ? upperFl * 100 : Infinity };
}

/** Lowest and highest altitude, feet: F) and G) first, then the Q-line; 0 to Infinity when neither says. */
export function notamLevelsFt(notam: { text: string; geo: NotamGeo | null }): {
  lowest: number;
  highest: number;
} {
  const bounds = notam.geo?.altBounds;
  const qLine = qLineFeet(notam.text);
  return {
    lowest: bounds?.lower ? feetOf(bounds.lower) : qLine.lowest,
    highest: upperFeet(bounds?.upper) ?? qLine.highest,
  };
}
