import { afterEach, describe, expect, it, vi } from "vitest";

import { getAirportTrafficTool } from "../../../src/tools/airspace/get-airport-traffic";
import { LLBG, aircraftAt, stubFetch } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

async function ok(args: Record<string, unknown>) {
  const result = await getAirportTrafficTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

// Southeast of the airport heading northwest and descending: an arrival.
const arrival = aircraftAt(
  LLBG,
  { bearingDeg: 125, distanceNm: 8 },
  { track: 305, baro_rate: -800, alt_baro: 2600, flight: "ARR1 " },
);
// Northwest heading away and climbing: a departure.
const departure = aircraftAt(
  LLBG,
  { bearingDeg: 305, distanceNm: 6 },
  { track: 300, baro_rate: 2000, alt_baro: 4000, flight: "DEP1 " },
);
const parked = aircraftAt(
  LLBG,
  { bearingDeg: 0, distanceNm: 0.3 },
  { alt_baro: "ground", gs: 0, flight: "GND1 " },
);
const cruising = aircraftAt(
  LLBG,
  { bearingDeg: 200, distanceNm: 15 },
  { alt_baro: 36000, baro_rate: 0, track: 20, flight: "CRZ1 " },
);
const silent = aircraftAt(
  LLBG,
  { bearingDeg: 90, distanceNm: 12 },
  { baro_rate: null, geom_rate: null, flight: "UNK1 " },
);
const outside = aircraftAt(LLBG, { bearingDeg: 90, distanceNm: 40 }, { flight: "FAR1 " });

describe("get_airport_traffic", () => {
  it("lists aircraft in the radius nearest first, each with its movement", async () => {
    const calls = stubFetch({
      "api.adsb.lol": {
        status: 200,
        body: { ac: [outside, cruising, silent, departure, arrival, parked] },
      },
    });
    const data = await ok({ icao: "LLBG", radiusNm: 20 });
    expect(calls[0]).toBe("https://api.adsb.lol/v2/point/32.0114/34.8867/20");
    expect(data.source).toBe("adsb.lol");
    expect(data.aircraft.map((item) => [item.callsign, item.movement])).toEqual([
      ["GND1", "on_ground"],
      ["DEP1", "departing"],
      ["ARR1", "arriving"],
      ["UNK1", "unknown"],
      ["CRZ1", "other"],
    ]);
    expect(data.counts).toEqual({
      total: 5,
      on_ground: 1,
      arriving: 1,
      departing: 1,
      other: 1,
      unknown: 1,
    });
    expect(data.arrivalsBySector).toEqual({ SE: 1 });
    expect(data.departuresBySector).toEqual({ NW: 1 });
    expect(data.aircraft[2]?.distanceNm).toBeCloseTo(8, 0);
    expect(data.aircraft[2]?.bearingFromCenterDeg).toBeCloseTo(125, -1);
  });

  it("truncates the list at maxResults but counts every aircraft", async () => {
    stubFetch({ "api.adsb.lol": { status: 200, body: { ac: [arrival, departure, parked] } } });
    const data = await ok({ icao: "LLBG", maxResults: 1 });
    expect(data.aircraft).toHaveLength(1);
    expect(data.isTruncated).toBe(true);
    expect(data.counts.total).toBe(3);
  });

  it("falls back to adsb.fi, then OpenSky, when a source fails", async () => {
    const calls = stubFetch({
      "api.adsb.lol": { status: 503 },
      "opendata.adsb.fi": new Error("socket hang up"),
      "opensky-network.org": {
        status: 200,
        body: {
          time: 1_800_000_000,
          states: [
            [
              "738001",
              "OSK1    ",
              "Israel",
              1_799_999_999,
              1_800_000_000,
              34.95,
              32.05,
              914.4,
              false,
              82.3,
              300,
              -5.08,
              null,
              950,
              "1000",
              false,
              0,
            ],
          ],
        },
      },
    });
    const data = await ok({ icao: "LLBG", radiusNm: 20 });
    expect(calls[1]).toBe("https://opendata.adsb.fi/api/v3/lat/32.0114/lon/34.8867/dist/20");
    expect(calls[2]).toMatch(
      /opensky-network\.org\/api\/states\/all\?lamin=31\.6781&lomin=34\.4936/,
    );
    expect(data.source).toBe("OpenSky Network");
    expect(data.aircraft[0]).toMatchObject({
      callsign: "OSK1",
      baroAltitudeFt: 3000,
      groundSpeedKt: 160,
      verticalRateFpm: -1000,
    });
  });

  it("treats an empty answer as an empty sky, not a failure", async () => {
    const calls = stubFetch({ "api.adsb.lol": { status: 200, body: { ac: [] } } });
    const data = await ok({ icao: "LLBG" });
    expect(calls).toHaveLength(1);
    expect(data.counts.total).toBe(0);
  });

  it("fails with every source's reason when none answers", async () => {
    stubFetch({});
    const result = await getAirportTrafficTool.execute({ icao: "LLBG" });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error).toMatch(
        /adsb\.lol: HTTP 404; adsb\.fi: HTTP 404; OpenSky Network: HTTP 404/,
      );
  });

  it("rejects a radius over 250 NM and an unknown airport", async () => {
    expect((await getAirportTrafficTool.execute({ icao: "LLBG", radiusNm: 300 })).success).toBe(
      false,
    );
    stubFetch({});
    const result = await getAirportTrafficTool.execute({ icao: "ZZZZ" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/get_airspace_density/);
  });
});
