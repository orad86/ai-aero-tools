import { afterEach, describe, expect, it, vi } from "vitest";

import { getAirspaceDensityTool } from "../../../src/tools/airspace/get-airspace-density";
import { aircraftAt, stubFetch } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const CENTER = { latitude: 32, longitude: 34.9 };
const traffic = [
  aircraftAt(CENTER, { bearingDeg: 0, distanceNm: 5 }, { alt_baro: "ground" }),
  aircraftAt(CENTER, { bearingDeg: 90, distanceNm: 10 }, { alt_baro: 4000 }),
  aircraftAt(CENTER, { bearingDeg: 180, distanceNm: 20 }, { alt_baro: 15000 }),
  aircraftAt(CENTER, { bearingDeg: 270, distanceNm: 30 }, { alt_baro: 37000 }),
  aircraftAt(CENTER, { bearingDeg: 45, distanceNm: 40 }, { alt_baro: 41000 }),
  aircraftAt(CENTER, { bearingDeg: 135, distanceNm: 45 }, { alt_baro: null }),
  aircraftAt(CENTER, { bearingDeg: 225, distanceNm: 70 }, { alt_baro: 20000 }),
];

async function ok(args: Record<string, unknown>) {
  const result = await getAirspaceDensityTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("get_airspace_density", () => {
  it("counts aircraft in the circle by 10,000 ft band", async () => {
    stubFetch({ "api.adsb.lol": { status: 200, body: { ac: traffic } } });
    const data = await ok({ ...CENTER, radiusNm: 50 });
    expect(data).toMatchObject({
      aircraftCount: 6,
      airborneCount: 5,
      onGroundCount: 1,
      areaSqNm: 7854,
      // 6 / 7854 × 1000
      densityPer1000SqNm: 0.8,
      unknownAltitudeCount: 1,
    });
    expect(data.altitudeBands).toEqual([
      { fromFt: 0, toFt: 10000, count: 1 },
      { fromFt: 10000, toFt: 20000, count: 1 },
      { fromFt: 20000, toFt: 30000, count: 0 },
      { fromFt: 30000, toFt: 40000, count: 1 },
      { fromFt: 40000, toFt: null, count: 1 },
    ]);
  });

  it("with altitude limits counts only aircraft with an altitude inside them", async () => {
    stubFetch({ "api.adsb.lol": { status: 200, body: { ac: traffic } } });
    const data = await ok({ ...CENTER, radiusNm: 50, minAltitudeFt: 10000, maxAltitudeFt: 40000 });
    expect(data).toMatchObject({ aircraftCount: 2, onGroundCount: 0, unknownAltitudeCount: 1 });
    expect(data.notes.join(" ")).toMatch(/not counted/);
  });

  it("rejects a minimum above the maximum, and a missing position", async () => {
    expect(
      (
        await getAirspaceDensityTool.execute({
          ...CENTER,
          minAltitudeFt: 20000,
          maxAltitudeFt: 10000,
        })
      ).success,
    ).toBe(false);
    expect((await getAirspaceDensityTool.execute({ radiusNm: 10 })).success).toBe(false);
  });

  it("fails when no source answers", async () => {
    stubFetch({
      "api.adsb.lol": { status: 500 },
      "opendata.adsb.fi": { status: 429 },
      "opensky-network.org": { status: 503 },
    });
    const result = await getAirspaceDensityTool.execute(CENTER);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/HTTP 429/);
  });
});
