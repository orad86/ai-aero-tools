import { describe, expect, it } from "vitest";

import {
  distanceToAreaNm,
  sampleRoute,
  sigmetsNear,
  type Sigmet,
} from "../../src/utils/weather/sigmets";

const square = (south: number, west: number, sizeDeg: number) => [
  { latitude: south, longitude: west },
  { latitude: south, longitude: west + sizeDeg },
  { latitude: south + sizeDeg, longitude: west + sizeDeg },
  { latitude: south + sizeDeg, longitude: west },
];

describe("SIGMET geometry", () => {
  it("does not put an area on the far side of the world on the route", () => {
    // New York to Miami, and a SIGMET over China: 180 degrees of longitude away (issue 68).
    const china = square(28, 88, 21).map((corner) => ({
      ...corner,
      latitude: Math.min(corner.latitude, 33),
    }));
    const offFlorida = { latitude: 30.78, longitude: -78.36 };
    expect(distanceToAreaNm(offFlorida, china)).toBeGreaterThan(5000);
    expect(distanceToAreaNm({ latitude: 30, longitude: 100 }, china)).toBe(0);
  });

  it("keeps an area across the antimeridian in one piece, seen from either side", () => {
    const area = square(-40, 175, 10);
    for (const longitude of [178, -178]) {
      expect(distanceToAreaNm({ latitude: -35, longitude }, area)).toBe(0);
    }
    expect(distanceToAreaNm({ latitude: -35, longitude: 0 }, area)).toBeGreaterThan(5000);
  });

  it("is 0 inside the area and the distance to the nearest edge outside it", () => {
    const area = square(30, 30, 2);
    expect(distanceToAreaNm({ latitude: 31, longitude: 31 }, area)).toBe(0);
    // 1° of latitude south of the southern edge: 60 nm.
    expect(distanceToAreaNm({ latitude: 29, longitude: 31 }, area)).toBeCloseTo(60, 0);
  });

  it("measures areas that cross the antimeridian", () => {
    const area = [
      { latitude: 50, longitude: 179 },
      { latitude: 50, longitude: -179 },
      { latitude: 52, longitude: -179 },
      { latitude: 52, longitude: 179 },
    ];
    expect(distanceToAreaNm({ latitude: 51, longitude: 179.5 }, area)).toBe(0);
    expect(distanceToAreaNm({ latitude: 51, longitude: -179.5 }, area)).toBe(0);
    // 1° of longitude east of the area at 51° N: about 38 nm.
    expect(distanceToAreaNm({ latitude: 51, longitude: -178 }, area)).toBeCloseTo(37.8, 0);
  });

  it("samples the track between waypoints, so an area between them is found", () => {
    const route = [
      { latitude: 32, longitude: 30 },
      { latitude: 32, longitude: 36 },
    ];
    const samples = sampleRoute(route);
    expect(samples.length).toBeGreaterThan(30);
    const sigmet: Sigmet = {
      format: "international",
      fir: "TEST",
      hazard: "TS",
      qualifier: "EMBD",
      baseFt: null,
      topFt: 35000,
      validFromUtc: "2026-12-07T12:00:00.000Z",
      validToUtc: "2026-12-07T16:00:00.000Z",
      raw: "TEST SIGMET 1",
      area: square(31.9, 32.9, 0.2),
    };
    expect(sigmetsNear([sigmet], route, 10)).toEqual([]);
    expect(sigmetsNear([sigmet], samples, 10).map((item) => item.distanceNm)).toEqual([0]);
  });
});
