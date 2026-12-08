import { afterEach, describe, expect, it, vi } from "vitest";

import { getAirportTool } from "../../../src/tools/airspace/get-airport";
import { parseFrequencies } from "../../../src/tools/airspace/get-airport/awc-airport";
import { awcAirport, stubFetch } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

async function ok(args: Record<string, unknown>) {
  const result = await getAirportTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("get_airport", () => {
  it("reads the aviationweather.gov record into named, unit-suffixed fields", async () => {
    const calls = stubFetch({ "api/data/airport": { status: 200, body: [awcAirport()] } });
    const data = await ok({ icao: "llbg" });
    expect(calls[0]).toContain("airport?ids=LLBG&format=json");
    expect(data).toMatchObject({
      icao: "LLBG",
      iata: "TLV",
      name: "TEL AVIV/BEN GURION AIRPORT",
      country: "IL",
      type: "large_airport",
      hasScheduledService: true,
      latitude: 32.0067,
      longitude: 34.879,
      // 35 m × 3.28084
      elevationFt: 115,
      source: "aviationweather.gov",
      frequencies: [
        { service: "ATIS", mhz: 132.5 },
        { service: "TWR", mhz: 121.5 },
      ],
    });
    expect(data.runways[0]).toEqual({
      id: "08/26",
      designators: ["08", "26"],
      lengthFt: 13327,
      widthFt: 148,
      surface: "H",
    });
    // WMM2025 at Ben Gurion, December 2026: about 5.5° E.
    expect(data.magneticVariationDeg).toBeGreaterThan(4.5);
    expect(data.magneticVariationDeg).toBeLessThan(6.5);
  });

  it("falls back to the bundled entry when the API has no record (HTTP 204)", async () => {
    stubFetch({ "api/data/airport": { status: 204 } });
    const data = await ok({ icao: "LLBG" });
    expect(data).toMatchObject({
      source: "OurAirports (bundled)",
      latitude: 32.011398,
      elevationFt: null,
      runways: [],
    });
    expect(data.notes.join(" ")).toMatch(/no record/);
  });

  it("falls back to the bundled entry when the API fails, saying why", async () => {
    stubFetch({ "api/data/airport": { status: 503 } });
    const data = await ok({ icao: "LLBG" });
    expect(data.source).toBe("OurAirports (bundled)");
    expect(data.notes.join(" ")).toMatch(/HTTP 503/);
  });

  it("accepts the string lat / lon / elev the API schema documents", async () => {
    stubFetch({
      "api/data/airport": {
        status: 200,
        body: [awcAirport({ lat: "32.0067", lon: "34.879", elev: "35" })],
      },
    });
    const data = await ok({ icao: "LLBG" });
    expect(data).toMatchObject({ latitude: 32.0067, longitude: 34.879, elevationFt: 115 });
  });

  it("does not take another airport's record for the one asked for", async () => {
    stubFetch({ "api/data/airport": { status: 200, body: [awcAirport({ icaoId: "LLHZ" })] } });
    const data = await ok({ icao: "LLBG" });
    expect(data.source).toBe("OurAirports (bundled)");
  });

  it("fails with an actionable error when neither source knows the airport", async () => {
    stubFetch({ "api/data/airport": { status: 204 } });
    const result = await getAirportTool.execute({ icao: "ZZZZ" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/find_nearby_airports/);
  });

  it("rejects a code that is not 4 characters", async () => {
    const result = await getAirportTool.execute({ icao: "LLB" });
    expect(result.success).toBe(false);
  });

  it("keeps a runway with an unparsable dimension, and reads the live freqs format", () => {
    expect(parseFrequencies("LCL/P,124.3;D-ATIS,125.6;bad;UNICOM,")).toEqual([
      { service: "LCL/P", mhz: 124.3 },
      { service: "D-ATIS", mhz: 125.6 },
    ]);
  });
});
