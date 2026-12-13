// Points written as coordinates instead of names, as flight plans and oceanic clearances use them.
//
// ICAO Doc 4444 Item 15c: 2 or 4 digits of latitude, N/S, 3 or 5 digits of longitude, E/W
// (46N078W, 4620N07805W).
// ARINC 424 five-character names for whole degrees, as navigation databases store them. The letter
// gives the quadrant (N: north/west, E: north/east, S: south/east, W: south/west) and its place the
// longitude: last for 0-99 (5520N = 55N 020W), third for 100-180 (55N20 = 55N 120W), first for a
// half-degree latitude with longitude 0-99 (N5520 = 55°30'N 020W).

import type { GeoPoint } from "../../../utils/geodesy";

const ICAO = /^(\d{2})(\d{2})?([NS])(\d{3})(\d{2})?([EW])$/;
const ARINC_LONGITUDE_BELOW_100 = /^(\d{2})(\d{2})([NESW])$/;
const ARINC_LONGITUDE_100_OR_MORE = /^(\d{2})([NESW])(\d{2})$/;
const ARINC_HALF_DEGREE_LATITUDE = /^([NESW])(\d{2})(\d{2})$/;

/** Signs of latitude and longitude for an ARINC 424 quadrant letter. */
const QUADRANT: Readonly<Record<string, readonly [number, number]>> = {
  N: [1, -1],
  E: [1, 1],
  S: [-1, 1],
  W: [-1, -1],
};

function valid(point: GeoPoint): GeoPoint | null {
  return Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180 ? point : null;
}

function icaoPoint(token: string): GeoPoint | null {
  const match = ICAO.exec(token);
  if (!match) return null;
  const [, latDeg = "0", latMin = "0", ns, lonDeg = "0", lonMin = "0", ew] = match;
  return valid({
    latitude: (Number(latDeg) + Number(latMin) / 60) * (ns === "S" ? -1 : 1),
    longitude: (Number(lonDeg) + Number(lonMin) / 60) * (ew === "W" ? -1 : 1),
  });
}

function arincPoint(token: string): GeoPoint | null {
  const below100 = ARINC_LONGITUDE_BELOW_100.exec(token);
  const above100 = ARINC_LONGITUDE_100_OR_MORE.exec(token);
  const half = ARINC_HALF_DEGREE_LATITUDE.exec(token);
  const [latitude, longitude, letter] = below100
    ? [Number(below100[1]), Number(below100[2]), below100[3]]
    : above100
      ? [Number(above100[1]), 100 + Number(above100[3]), above100[2]]
      : half
        ? [Number(half[2]) + 0.5, Number(half[3]), half[1]]
        : [0, 0, undefined];
  const signs = letter ? QUADRANT[letter] : undefined;
  return signs ? valid({ latitude: latitude * signs[0], longitude: longitude * signs[1] }) : null;
}

/** The position a coordinates token names (ICAO Item 15c or ARINC 424), or null. */
export function coordinatesPoint(token: string): GeoPoint | null {
  const upper = token.trim().toUpperCase();
  return icaoPoint(upper) ?? arincPoint(upper);
}
