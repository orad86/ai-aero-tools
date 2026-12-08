// World Magnetic Model (WMM2025): the Earth's main magnetic field at a position, height and date,
// and from it the magnetic variation (declination). Follows "The US/UK World Magnetic Model for
// 2025-2030: Technical Report" (NOAA NCEI / BGS), section 1.2: geodetic to geocentric coordinates
// (WGS 84), coefficients advanced linearly from the epoch, the field from the spherical-harmonic
// expansion with Schmidt semi-normalised associated Legendre functions, then rotated back to the
// geodetic frame. Checked against NOAA's published WMM2025 test values (tests/utils/wmm.test.ts).

import { WMM_COEFFICIENTS, WMM_EPOCH, WMM_MODEL, WMM_VALID_UNTIL } from "./wmm2025-coefficients";

const MAX_DEGREE = 12;
/** Geomagnetic reference radius, km. */
const REFERENCE_RADIUS_KM = 6371.2;
/** WGS 84 semi-major axis (km) and flattening. */
const WGS84_A_KM = 6378.137;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const DEG = Math.PI / 180;

export interface MagneticField {
  /** North, east and down components in the geodetic frame, nT. */
  northNt: number;
  eastNt: number;
  downNt: number;
  /** Horizontal intensity, nT. Below about 2,000 nT (near the magnetic poles) compasses are unreliable. */
  horizontalNt: number;
  /** Declination: positive east of true north, degrees. */
  declinationDeg: number;
  /** Inclination (dip): positive down, degrees. */
  inclinationDeg: number;
}

type Grid = number[][];
const grid = (): Grid =>
  Array.from({ length: MAX_DEGREE + 1 }, () => new Array<number>(MAX_DEGREE + 1).fill(0));

/** Gauss coefficients g, h at the date, nT. */
function coefficientsAt(decimalYear: number): { g: Grid; h: Grid } {
  const years = decimalYear - WMM_EPOCH;
  const g = grid();
  const h = grid();
  for (const [n, m, gValue, hValue, gDot, hDot] of WMM_COEFFICIENTS) {
    setCell(g, [n, m], gValue + years * gDot);
    setCell(h, [n, m], hValue + years * hDot);
  }
  return { g, h };
}

function setCell(target: Grid, [n, m]: readonly [number, number], value: number): void {
  const row = target[n];
  if (row) row[m] = value;
}

const cell = (source: Grid, n: number, m: number): number => source[n]?.[m] ?? 0;

/** Geocentric radius (km) and latitude (rad) of a geodetic position and ellipsoidal height. */
function toGeocentric(
  latitudeDeg: number,
  heightKm: number,
): { radiusKm: number; latitude: number } {
  const latitude = latitudeDeg * DEG;
  const primeVertical = WGS84_A_KM / Math.sqrt(1 - WGS84_E2 * Math.sin(latitude) ** 2);
  const p = (primeVertical + heightKm) * Math.cos(latitude);
  const z = (primeVertical * (1 - WGS84_E2) + heightKm) * Math.sin(latitude);
  const radiusKm = Math.hypot(p, z);
  return { radiusKm, latitude: Math.asin(z / radiusKm) };
}

/**
 * Schmidt semi-normalised associated Legendre functions P(n, m) of cos(colatitude) and their
 * derivatives with respect to colatitude, by the Gauss-normalised recursion then the Schmidt factors.
 */
function legendre(colatitude: number): { p: Grid; dp: Grid } {
  const cosT = Math.cos(colatitude);
  const sinT = Math.sin(colatitude);
  const p = grid();
  const dp = grid();
  setCell(p, [0, 0], 1);
  for (let n = 1; n <= MAX_DEGREE; n += 1) {
    for (let m = 0; m <= n; m += 1) legendreStep({ p, dp, n, m, cosT, sinT });
  }
  applySchmidtFactors(p, dp);
  return { p, dp };
}

function legendreStep(step: {
  p: Grid;
  dp: Grid;
  n: number;
  m: number;
  cosT: number;
  sinT: number;
}): void {
  const { p, dp, n, m, cosT, sinT } = step;
  if (n === m) {
    setCell(p, [n, m], sinT * cell(p, n - 1, m - 1));
    setCell(dp, [n, m], sinT * cell(dp, n - 1, m - 1) + cosT * cell(p, n - 1, m - 1));
    return;
  }
  const k = n > 1 ? ((n - 1) ** 2 - m ** 2) / ((2 * n - 1) * (2 * n - 3)) : 0;
  setCell(p, [n, m], cosT * cell(p, n - 1, m) - k * cell(p, n - 2, m));
  setCell(
    dp,
    [n, m],
    cosT * cell(dp, n - 1, m) - sinT * cell(p, n - 1, m) - k * cell(dp, n - 2, m),
  );
}

function applySchmidtFactors(p: Grid, dp: Grid): void {
  let factorM0 = 1;
  for (let n = 1; n <= MAX_DEGREE; n += 1) {
    factorM0 *= (2 * n - 1) / n;
    let factor = factorM0;
    for (let m = 0; m <= n; m += 1) {
      if (m > 0) factor *= Math.sqrt(((n - m + 1) * (m === 1 ? 2 : 1)) / (n + m));
      setCell(p, [n, m], cell(p, n, m) * factor);
      setCell(dp, [n, m], cell(dp, n, m) * factor);
    }
  }
}

/** Field components in the geocentric spherical frame (north, east, down), nT. */
function sphericalField(params: {
  radiusKm: number;
  colatitude: number;
  longitude: number;
  decimalYear: number;
}): { north: number; east: number; down: number } {
  const { g, h } = coefficientsAt(params.decimalYear);
  const { p, dp } = legendre(params.colatitude);
  const sinT = Math.max(Math.sin(params.colatitude), 1e-10);
  let north = 0;
  let east = 0;
  let down = 0;
  for (let n = 1; n <= MAX_DEGREE; n += 1) {
    const scale = (REFERENCE_RADIUS_KM / params.radiusKm) ** (n + 2);
    for (let m = 0; m <= n; m += 1) {
      const cosM = Math.cos(m * params.longitude);
      const sinM = Math.sin(m * params.longitude);
      const radial = cell(g, n, m) * cosM + cell(h, n, m) * sinM;
      north += scale * radial * cell(dp, n, m);
      east += (scale * m * (cell(g, n, m) * sinM - cell(h, n, m) * cosM) * cell(p, n, m)) / sinT;
      down -= scale * (n + 1) * radial * cell(p, n, m);
    }
  }
  return { north, east, down };
}

/** Decimal year of a date, e.g. 2026-07-02 → 2026.5. */
export function decimalYear(date: Date): number {
  const year = date.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  return year + (date.getTime() - start) / (end - start);
}

/** Whether WMM2025 covers a date (2025.0 up to, not including, 2030.0). */
export function isModelValidAt(date: Date): boolean {
  const year = decimalYear(date);
  return year >= WMM_EPOCH && year < WMM_VALID_UNTIL;
}

/**
 * The WMM2025 main field at a geodetic position. Throws outside the model's validity
 * (2025.0-2030.0): an extrapolated variation would be a guess.
 */
export function magneticField(point: {
  latitude: number;
  longitude: number;
  heightKm?: number;
  date?: Date;
}): MagneticField {
  const date = point.date ?? new Date();
  const year = decimalYear(date);
  if (!isModelValidAt(date)) {
    throw new Error(
      `${WMM_MODEL} is valid from ${String(WMM_EPOCH)} to ${String(WMM_VALID_UNTIL)}; ${year.toFixed(2)} is outside it.`,
    );
  }
  const geocentric = toGeocentric(point.latitude, point.heightKm ?? 0);
  const field = sphericalField({
    radiusKm: geocentric.radiusKm,
    colatitude: Math.PI / 2 - geocentric.latitude,
    longitude: point.longitude * DEG,
    decimalYear: year,
  });
  const rotation = geocentric.latitude - point.latitude * DEG;
  const northNt = field.north * Math.cos(rotation) - field.down * Math.sin(rotation);
  const downNt = field.north * Math.sin(rotation) + field.down * Math.cos(rotation);
  const horizontalNt = Math.hypot(northNt, field.east);
  return {
    northNt,
    eastNt: field.east,
    downNt,
    horizontalNt,
    declinationDeg: Math.atan2(field.east, northNt) / DEG,
    inclinationDeg: Math.atan2(downNt, horizontalNt) / DEG,
  };
}

/** Magnetic variation (declination), degrees, east positive, rounded to 0.1°. Sea level. */
export function magneticVariationDeg(
  point: { latitude: number; longitude: number },
  date: Date = new Date(),
): number {
  return Math.round(magneticField({ ...point, date }).declinationDeg * 10) / 10;
}

/** Magnetic course or bearing from a true one: magnetic = true − variation (east positive). */
export function toMagneticDeg(trueDeg: number, variationDeg: number): number {
  const magnetic = (((trueDeg - variationDeg) % 360) + 360) % 360;
  return Math.round(magnetic) === 0 ? 360 : Math.round(magnetic);
}

export const MAGNETIC_MODEL = `${WMM_MODEL} (NOAA NCEI / BGS, public domain)`;
