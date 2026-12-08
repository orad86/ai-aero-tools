import { describe, it, expect, vi } from "vitest";

// Stub AIRAC and external HTTP — we never want network in this test.
const mockFetch = vi.fn().mockResolvedValue({
  ok: true,
  status: 200,
  json: () => Promise.resolve({ data: [], results: [] }),
  text: () => Promise.resolve(""),
});
vi.stubGlobal("fetch", mockFetch);

// Stub airports — only the IDs the tests reference so the 1.5 MB real
// airports DB doesn't have to load.
vi.mock("../../src/data/airports.ts", () => ({
  COMPLETE_AIRPORT_DATABASE: [
    { icao: "LLBG", name: "Ben Gurion", lat: 32.0114, lon: 34.8867, elev: 135 },
    { icao: "LLHA", name: "Haifa", lat: 32.8094, lon: 35.0431, elev: 28 },
    { icao: "LLHZ", name: "Herzliya", lat: 32.1797, lon: 34.8347, elev: 90 },
    { icao: "LLMG", name: "Megiddo", lat: 32.5972, lon: 35.2347, elev: 60 },
    { icao: "LCLK", name: "Larnaca", lat: 34.875, lon: 33.625, elev: 7 },
    { icao: "KJFK", name: "JFK", lat: 40.6413, lon: -73.7781, elev: 13 },
  ],
}));

import {
  VFR_WAYPOINTS_IL,
  VFR_WAYPOINTS_IL_BY_ID,
  IL_FIR_BBOX,
  isInsideIlFir,
} from "../../src/data/vfr-waypoints-il";
import { CVFR_GRAPH_IL } from "../../src/data/cvfr-graph-il";

describe("isInsideIlFir helper", () => {
  it("accepts coordinates within the LLLL FIR bbox", () => {
    expect(isInsideIlFir({ latitude: 32.0114, longitude: 34.8867 })).toBe(true); // LLBG
    expect(isInsideIlFir({ latitude: 32.6031, longitude: 35.2816 })).toBe(true); // AFULA
  });

  it("rejects coordinates outside the bbox", () => {
    expect(isInsideIlFir({ latitude: 34.875, longitude: 33.625 })).toBe(false); // LCLK
    expect(isInsideIlFir({ latitude: 40.6413, longitude: -73.7781 })).toBe(false); // KJFK
    expect(isInsideIlFir({ latitude: 51.5, longitude: -0.13 })).toBe(false); // London
  });

  it("treats bbox edges inclusively", () => {
    expect(
      isInsideIlFir({
        latitude: IL_FIR_BBOX.latMin,
        longitude: IL_FIR_BBOX.lonMin,
      }),
    ).toBe(true);
    expect(
      isInsideIlFir({
        latitude: IL_FIR_BBOX.latMax,
        longitude: IL_FIR_BBOX.lonMax,
      }),
    ).toBe(true);
  });
});

describe("VFR waypoint dataset integrity (IAA Oct-2025)", () => {
  it("contains the expected number of CVFR reporting points", () => {
    expect(VFR_WAYPOINTS_IL.length).toBeGreaterThanOrEqual(170);
  });

  it("indexes every entry into the by-id map", () => {
    expect(VFR_WAYPOINTS_IL_BY_ID.size).toBe(VFR_WAYPOINTS_IL.length);
    for (const wp of VFR_WAYPOINTS_IL) {
      expect(VFR_WAYPOINTS_IL_BY_ID.get(wp.identifier)).toBe(wp);
    }
  });

  it("places every point inside the LLLL FIR bbox", () => {
    for (const wp of VFR_WAYPOINTS_IL) {
      expect(isInsideIlFir(wp.coordinates)).toBe(true);
    }
  });

  it("has unique identifiers", () => {
    const ids = new Set(VFR_WAYPOINTS_IL.map((wp) => wp.identifier));
    expect(ids.size).toBe(VFR_WAYPOINTS_IL.length);
  });

  it("includes well-known reporting points (EVLYM, AFULA, GILAM, TAVOR)", () => {
    for (const id of ["EVLYM", "AFULA", "GILAM", "TAVOR"]) {
      expect(VFR_WAYPOINTS_IL_BY_ID.has(id)).toBe(true);
    }
  });
});

describe("CVFR graph integrity", () => {
  it("has nodes that are all valid CVFR identifiers", () => {
    expect(CVFR_GRAPH_IL.size).toBeGreaterThan(100);
    for (const id of CVFR_GRAPH_IL.keys()) {
      expect(VFR_WAYPOINTS_IL_BY_ID.has(id)).toBe(true);
    }
  });

  it("is symmetric (every edge has a reverse)", () => {
    for (const [from, edges] of CVFR_GRAPH_IL.entries()) {
      for (const e of edges) {
        const back = CVFR_GRAPH_IL.get(e.to);
        expect(back).toBeDefined();
        expect(back!.some((x) => x.to === from)).toBe(true);
      }
    }
  });

  it("has reasonable edge distances (≤ 30 nm per published segment)", () => {
    for (const edges of CVFR_GRAPH_IL.values()) {
      for (const e of edges) {
        expect(e.distNm).toBeGreaterThan(0);
        expect(e.distNm).toBeLessThan(30);
      }
    }
  });
});
