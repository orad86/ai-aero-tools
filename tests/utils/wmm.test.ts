import { describe, expect, it } from "vitest";

import {
  decimalYear,
  magneticField,
  magneticVariationDeg,
  toMagneticDeg,
} from "../../src/utils/magnetic/wmm";

/**
 * NOAA's WMM2025 test values (WMM2025_TEST_VALUES.txt): date, height km, latitude, longitude,
 * X, Y, Z (nT), declination (deg).
 */
const NOAA_TEST_VALUES = [
  [2025.0, 0, 80, 0, 6521.6, 145.9, 54791.5, 1.28],
  [2025.0, 0, 0, 120, 39677.8, -109.6, -10580.2, -0.16],
  [2025.0, 0, -80, 240, 6117.5, 15751.9, -52022.5, 68.78],
  [2025.0, 100, 80, 0, 6216.0, 92.4, 52598.8, 0.85],
  [2025.0, 100, 0, 120, 37688.6, -96.2, -10152.1, -0.15],
  [2025.0, 100, -80, 240, 5907.6, 14780.3, -49540.7, 68.21],
  [2027.5, 0, 80, 0, 6500.8, 294.5, 54869.4, 2.59],
  [2027.5, 0, 0, 120, 39701.6, -167.4, -10381.8, -0.24],
  [2027.5, 0, -80, 240, 6200.7, 15730.3, -51783.7, 68.49],
  [2027.5, 100, 80, 0, 6196.7, 233.8, 52670.5, 2.16],
  [2027.5, 100, 0, 120, 37711.5, -148.7, -9969.8, -0.23],
  [2027.5, 100, -80, 240, 5984.0, 14760.1, -49317.7, 67.93],
] as const;

/** The instant of a decimal year (inverse of decimalYear). */
function dateOf(year: number): Date {
  const whole = Math.floor(year);
  const start = Date.UTC(whole, 0, 1);
  const end = Date.UTC(whole + 1, 0, 1);
  return new Date(start + (year - whole) * (end - start));
}

describe("WMM2025", () => {
  it.each(NOAA_TEST_VALUES)(
    "matches NOAA's test value at %d, %d km, %d°, %d°",
    (year, heightKm, latitude, longitude, north, east, down, declination) => {
      const field = magneticField({ latitude, longitude, heightKm, date: dateOf(year) });
      expect(field.northNt).toBeCloseTo(north, 0);
      expect(field.eastNt).toBeCloseTo(east, 0);
      expect(field.downNt).toBeCloseTo(down, 0);
      expect(field.declinationDeg).toBeCloseTo(declination, 2);
    },
  );

  it("gives the variation at LLBG and converts true to magnetic", () => {
    const variation = magneticVariationDeg(
      { latitude: 32.0114, longitude: 34.8867 },
      new Date("2026-12-07T00:00:00Z"),
    );
    // Eastern Mediterranean: a few degrees east.
    expect(variation).toBeGreaterThan(4.8);
    expect(variation).toBeLessThan(6);
    expect(toMagneticDeg(90, 5.4)).toBe(85);
    expect(toMagneticDeg(3, 5)).toBe(358);
    expect(toMagneticDeg(5, 5)).toBe(360);
  });

  it("refuses dates outside 2025.0-2030.0 rather than extrapolate", () => {
    expect(() =>
      magneticField({ latitude: 0, longitude: 0, date: new Date("2031-01-01") }),
    ).toThrow(/valid from 2025 to 2030/);
    expect(decimalYear(new Date("2026-01-01T00:00:00Z"))).toBe(2026);
  });
});
