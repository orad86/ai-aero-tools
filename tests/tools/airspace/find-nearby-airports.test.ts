import { afterEach, describe, expect, it, vi } from "vitest";

import { findNearbyAirportsTool } from "../../../src/tools/airspace/find-nearby-airports";

afterEach(() => {
  vi.restoreAllMocks();
});

async function ok(args: Record<string, unknown>) {
  const result = await findNearbyAirportsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("find_nearby_airports", () => {
  it("lists airports around an airport, nearest first, without the origin and without network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const data = await ok({ icao: "LLBG", radiusNm: 60, maxResults: 50 });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(data.origin).toMatchObject({ icao: "LLBG", name: "Ben Gurion International Airport" });
    expect(data.airports.map((airport) => airport.icao)).not.toContain("LLBG");
    expect(data.airports.length).toBeGreaterThan(3);
    const distances = data.airports.map((airport) => airport.distanceNm);
    expect(distances).toEqual([...distances].sort((first, second) => first - second));
    expect(Math.max(...distances)).toBeLessThanOrEqual(60);
    // Herzliya (LLHZ) is about 10 NM north of Ben Gurion.
    const herzliya = data.airports.find((airport) => airport.icao === "LLHZ");
    expect(herzliya?.distanceNm).toBeGreaterThan(8);
    expect(herzliya?.distanceNm).toBeLessThan(12);
    expect(herzliya?.trueBearingDeg).toBeGreaterThan(330);
    expect(data.metadata.sources[0]?.dataSource).toBe("bundled_airport_database");
  });

  it("searches around a position, and filters by size and scheduled service", async () => {
    const all = await ok({ latitude: 32.0, longitude: 34.9, radiusNm: 100, maxResults: 50 });
    const large = await ok({
      latitude: 32.0,
      longitude: 34.9,
      radiusNm: 100,
      minType: "large_airport",
      requireScheduledService: true,
    });
    expect(all.origin.icao).toBeNull();
    expect(large.airports.length).toBeGreaterThan(0);
    expect(large.airports.length).toBeLessThan(all.totalFound);
    for (const airport of large.airports) {
      expect(airport.type).toBe("large_airport");
      expect(airport.hasScheduledService).toBe(true);
    }
  });

  it("keeps only airports with a long enough runway, and gives each one's longest runway", async () => {
    const all = await ok({ icao: "CYQX", radiusNm: 400, maxResults: 50 });
    const long = await ok({ icao: "CYQX", radiusNm: 400, maxResults: 50, minRunwayLengthFt: 8000 });
    expect(long.airports.length).toBeGreaterThan(0);
    expect(long.totalFound).toBeLessThan(all.totalFound);
    for (const airport of long.airports)
      expect(airport.longestRunwayFt).toBeGreaterThanOrEqual(8000);
    expect(long.airports.map((airport) => airport.icao)).toContain("CYYT"); // St. John's, 8,502 ft
    expect(long.notes.join(" ")).toContain("declared distances");
  });

  it("caps the list at maxResults and reports how many matched", async () => {
    const data = await ok({ icao: "LLBG", radiusNm: 100, maxResults: 2 });
    expect(data.airports).toHaveLength(2);
    expect(data.totalFound).toBeGreaterThan(2);
  });

  it("returns an empty list in the middle of an ocean", async () => {
    const data = await ok({ latitude: -40, longitude: -130, radiusNm: 50 });
    expect(data.airports).toEqual([]);
  });

  it("needs either icao or a position, not both", async () => {
    expect((await findNearbyAirportsTool.execute({})).success).toBe(false);
    expect(
      (await findNearbyAirportsTool.execute({ icao: "LLBG", latitude: 32, longitude: 34 })).success,
    ).toBe(false);
    expect((await findNearbyAirportsTool.execute({ latitude: 32 })).success).toBe(false);
  });

  it("fails clearly for an airport the bundled data lacks", async () => {
    const result = await findNearbyAirportsTool.execute({ icao: "ZZZZ" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/not in the bundled airport database/);
  });
});
