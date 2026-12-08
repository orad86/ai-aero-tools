import { describe, expect, it } from "vitest";

import { fetchTrafficAround, type TrafficSource } from "../../src/utils/adsb/area";
import { openSkyPositions, readsbPositions } from "../../src/utils/adsb/reports";
import { movementOf, sectorOf, type NearbyAircraft } from "../../src/tools/airspace/shared/traffic";

const source = (name: string, around: TrafficSource["around"]): TrafficSource => ({ name, around });

describe("ADS-B reports", () => {
  it("reads readsb answers from both list keys and strips the TIS-B marker", () => {
    const aircraft = { hex: "~ABC123", flight: " ELY1 ", alt_baro: "ground", lat: 1, lon: 2 };
    expect(readsbPositions({ ac: [aircraft] })[0]).toMatchObject({
      icao24: "abc123",
      callsign: "ELY1",
      isOnGround: true,
      baroAltitudeFt: null,
    });
    expect(readsbPositions({ aircraft: [aircraft] })).toHaveLength(1);
    expect(readsbPositions({})).toEqual([]);
  });

  it("converts OpenSky metres and metres per second", () => {
    const [position] = openSkyPositions({
      time: 100,
      states: [["abc123", null, "X", 90, 100, 2, 1, 1000, false, 100, 45, 5, null, 1050, null]],
    });
    expect(position).toMatchObject({
      baroAltitudeFt: 3281,
      geoAltitudeFt: 3445,
      groundSpeedKt: 194.4,
      verticalRateFpm: 984,
      positionAgeSec: 10,
      callsign: null,
    });
    expect(openSkyPositions({ time: 1, states: null })).toEqual([]);
  });

  it("stops at the first source that answers and reports every failure otherwise", async () => {
    const area = { latitude: 0, longitude: 0, radiusNm: 10 };
    const snapshot = await fetchTrafficAround(area, [
      source("down", () => Promise.reject(new Error("HTTP 503"))),
      source("up", () => Promise.resolve([])),
      source("never", () => Promise.reject(new Error("should not be asked"))),
    ]);
    expect(snapshot).toEqual({ source: "up", aircraft: [] });
    await expect(
      fetchTrafficAround(area, [
        source("a", () => Promise.reject(new Error("HTTP 1"))),
        source("b", () => Promise.reject(new Error("HTTP 2"))),
      ]),
    ).rejects.toThrow(/a: HTTP 1; b: HTTP 2/);
  });
});

describe("movement", () => {
  const base: NearbyAircraft = {
    callsign: null,
    registration: null,
    icao24: "x",
    aircraftType: null,
    latitude: 0,
    longitude: 0,
    baroAltitudeFt: 3000,
    geoAltitudeFt: null,
    isOnGround: false,
    groundSpeedKt: 150,
    trackDeg: 270,
    verticalRateFpm: -800,
    squawk: null,
    positionAgeSec: 0,
    distanceNm: 8,
    bearingFromCenterDeg: 90,
  };

  it("classifies by vertical rate, altitude and track against the airport", () => {
    expect(movementOf(base)).toBe("arriving");
    expect(movementOf({ ...base, trackDeg: 90 })).toBe("other"); // descending away from the airport
    expect(movementOf({ ...base, trackDeg: 90, distanceNm: 2 })).toBe("arriving"); // close in: any track
    expect(movementOf({ ...base, verticalRateFpm: 1500, trackDeg: 90 })).toBe("departing");
    expect(movementOf({ ...base, verticalRateFpm: 1500 })).toBe("other"); // climbing toward the airport
    expect(movementOf({ ...base, verticalRateFpm: 100 })).toBe("other");
    expect(movementOf({ ...base, baroAltitudeFt: 12000 })).toBe("other");
    expect(movementOf({ ...base, trackDeg: null })).toBe("unknown");
    expect(movementOf({ ...base, isOnGround: true })).toBe("on_ground");
  });

  it("puts bearings in 45° sectors", () => {
    expect([0, 22, 23, 90, 200, 338].map(sectorOf)).toEqual(["N", "N", "NE", "E", "S", "N"]);
  });
});
