import { afterEach, describe, expect, it, vi } from "vitest";

import { getRunwayInUseTool } from "../../../src/tools/airspace/get-runway-in-use";
import {
  runwayDirections,
  windComponents,
} from "../../../src/tools/airspace/get-runway-in-use/runways";
import { windFromMetar } from "../../../src/tools/airspace/get-runway-in-use/wind";
import { metarRecord } from "../weather/fixtures";
import { aircraftAt, awcAirport, stubFetch, type Reply } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const AWC_LLBG = { latitude: 32.0067, longitude: 34.879 };
// Runway 30 is 300° magnetic, about 305° true with 5.5° E variation.
const onFinal30 = aircraftAt(
  AWC_LLBG,
  { bearingDeg: 125, distanceNm: 6 },
  { track: 304, baro_rate: -700, alt_baro: 1900, flight: "ELY1 " },
);
const onFinal30b = aircraftAt(
  AWC_LLBG,
  { bearingDeg: 126, distanceNm: 9 },
  { track: 306, baro_rate: -750, alt_baro: 2900, flight: "ELY2 " },
);
const departing30 = aircraftAt(
  AWC_LLBG,
  { bearingDeg: 305, distanceNm: 4 },
  { track: 303, baro_rate: 2500, alt_baro: 3500, flight: "ISR3 " },
);
// Descending on a downwind leg for 30: track 125, but on the wrong side for runway 12.
const downwind = aircraftAt(
  AWC_LLBG,
  { bearingDeg: 80, distanceNm: 5 },
  { track: 125, baro_rate: -500, alt_baro: 2500, flight: "DWN1 " },
);

function replies(overrides: Record<string, Reply> = {}): Record<string, Reply> {
  return {
    "api/data/airport": { status: 200, body: [awcAirport()] },
    "api/data/metar": { status: 200, body: [metarRecord({ wdir: 290, wspd: 12, wgst: 20 })] },
    "api.adsb.lol": { status: 200, body: { ac: [onFinal30, onFinal30b, departing30, downwind] } },
    ...overrides,
  };
}

async function ok(args: Record<string, unknown>) {
  const result = await getRunwayInUseTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("get_runway_in_use", () => {
  it("reports runways seen in use next to the wind-favoured runway", async () => {
    stubFetch(replies());
    const data = await ok({ icao: "LLBG" });
    expect(data.basis).toBe("traffic");
    expect(data.trafficSource).toBe("adsb.lol");
    expect(data.landing).toEqual([
      { designators: ["30"], trueHeadingDeg: 305, aircraftCount: 2, aircraft: ["ELY1", "ELY2"] },
    ]);
    expect(data.takeoff).toEqual([
      { designators: ["30"], trueHeadingDeg: 305, aircraftCount: 1, aircraft: ["ISR3"] },
    ]);
    expect(data.wind).toMatchObject({
      directionDeg: 290,
      speedKt: 12,
      gustKt: 20,
      source: "aviationweather.gov",
    });
    expect(data.favoredByWind).toEqual(["30"]);
    // 290° at 12 kt on 305° true: headwind 12·cos 15° = 11.6, crosswind 12·sin 15° = 3.1.
    expect(data.windComponents[0]).toEqual({
      designators: ["30"],
      headwindKt: 11.6,
      crosswindKt: 3.1,
    });
    expect(data.notes.join(" ")).toMatch(/gusts reach 20 kt/);
  });

  it("counts arrivals offset from the reference point, as at large airports, but not far off the centreline", async () => {
    // 35° off the approach bearing at 4 NM is 2.3 NM from the centreline: a threshold away from the ARP.
    const offset = aircraftAt(
      AWC_LLBG,
      { bearingDeg: 160, distanceNm: 4 },
      { track: 305, baro_rate: -700, alt_baro: 1500, flight: "OFF1 " },
    );
    // Same angle at 9 NM is 5.2 NM off the centreline: not on this approach.
    const wide = aircraftAt(
      AWC_LLBG,
      { bearingDeg: 160, distanceNm: 9 },
      { track: 305, baro_rate: -700, alt_baro: 3000, flight: "WID1 " },
    );
    stubFetch(replies({ "api.adsb.lol": { status: 200, body: { ac: [offset, wide] } } }));
    const data = await ok({ icao: "LLBG" });
    expect(data.landing).toEqual([
      { designators: ["30"], trueHeadingDeg: 305, aircraftCount: 1, aircraft: ["OFF1"] },
    ]);
  });

  it("raises the terminal band by the airport elevation", async () => {
    // At a 13,000 ft airport an arrival descends through 14,000 ft pressure altitude.
    const high = aircraftAt(
      AWC_LLBG,
      { bearingDeg: 125, distanceNm: 6 },
      { track: 304, baro_rate: -700, alt_baro: 14_000, flight: "HIGH1 " },
    );
    stubFetch(
      replies({
        "api/data/airport": { status: 200, body: [awcAirport({ elev: 3962 })] },
        "api.adsb.lol": { status: 200, body: { ac: [high] } },
      }),
    );
    const data = await ok({ icao: "LLBG" });
    expect(data.landing[0]?.aircraft).toEqual(["HIGH1"]);
  });

  it("uses the caller's METAR, in metres per second", async () => {
    const calls = stubFetch(replies());
    const data = await ok({
      icao: "LLBG",
      metar: "METAR LLBG 071620Z 03008MPS 9999 FEW030 15/07 Q1017",
    });
    expect(calls.some((url) => url.includes("metar"))).toBe(false);
    expect(data.wind).toMatchObject({ directionDeg: 30, speedKt: 16, source: "caller METAR" });
    expect(data.favoredByWind).toEqual(["03"]);
  });

  it("favours no runway in calm or variable wind", async () => {
    stubFetch(replies());
    const calm = await ok({ icao: "LLBG", metar: "METAR LLBG 071620Z 00000KT CAVOK 15/07 Q1017" });
    expect(calm.favoredByWind).toBeNull();
    const variable = await ok({
      icao: "LLBG",
      metar: "METAR LLBG 071620Z VRB04KT CAVOK 15/07 Q1017",
    });
    expect(variable.favoredByWind).toBeNull();
    expect(variable.windComponents).toEqual([]);
    expect(variable.notes.join(" ")).toMatch(/variable/);
  });

  it("falls back to the wind alone when no traffic source answers", async () => {
    stubFetch(replies({ "api.adsb.lol": { status: 500 } }));
    const data = await ok({ icao: "LLBG" });
    expect(data).toMatchObject({ basis: "wind", trafficSource: null, landing: [], takeoff: [] });
    expect(data.notes.join(" ")).toMatch(/Live traffic not available/);
  });

  it("answers basis none when there is neither traffic nor a METAR", async () => {
    stubFetch(
      replies({
        "api.adsb.lol": { status: 200, body: { ac: [] } },
        "api/data/metar": { status: 204 },
      }),
    );
    const data = await ok({ icao: "LLBG" });
    expect(data.basis).toBe("none");
    expect(data.notes.join(" ")).toMatch(/No METAR/);
  });

  it("fails when aviationweather.gov has no runways for the airport", async () => {
    stubFetch(
      replies({ "api/data/airport": { status: 200, body: [awcAirport({ runways: [] })] } }),
    );
    const result = await getRunwayInUseTool.execute({ icao: "LLBG" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/no runways/);
  });

  it("rejects a METAR that is too short to be one", async () => {
    expect((await getRunwayInUseTool.execute({ icao: "LLBG", metar: "27010KT" })).success).toBe(
      false,
    );
  });
});

describe("runway helpers", () => {
  it("groups parallel runways and converts designators to true headings", () => {
    const directions = runwayDirections(
      [
        {
          id: "09L/27R",
          designators: ["09L", "27R"],
          lengthFt: null,
          widthFt: null,
          surface: null,
        },
        {
          id: "09R/27L",
          designators: ["09R", "27L"],
          lengthFt: null,
          widthFt: null,
          surface: null,
        },
      ],
      -2,
    );
    expect(directions).toEqual([
      { designators: ["09L", "09R"], magneticHeadingDeg: 90, trueHeadingDeg: 88 },
      { designators: ["27L", "27R"], magneticHeadingDeg: 270, trueHeadingDeg: 268 },
    ]);
    expect(windComponents(directions, { directionDeg: 270, speedKt: 10 })[1]).toEqual({
      designators: ["09L", "09R"],
      headwindKt: -10,
      crosswindKt: 0.3,
    });
  });

  it("reads METAR wind groups", () => {
    expect(windFromMetar("LLBG 071620Z 27015G25KT 9999")).toMatchObject({
      directionDeg: 270,
      speedKt: 15,
      gustKt: 25,
    });
    expect(windFromMetar("LLBG 071620Z 36005KT 9999")).toMatchObject({ directionDeg: 0 });
    expect(windFromMetar("LLBG 071620Z 9999 NOSIG")).toBeNull();
  });
});
