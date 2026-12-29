import { describe, expect, it } from "vitest";

import { loadAirwayGraph } from "../../../src/data/loaders";
import { getWaypointTool } from "../../../src/tools/navigation";
import { loadWaypointIndex } from "../../../src/tools/navigation/shared/waypoint-index";

describe("get_waypoint", () => {
  it("looks up a fix by exact identifier, with kind and WMM2025 variation", async () => {
    const result = await getWaypointTool.execute({ identifier: "balma" });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.searchType).toBe("identifier");
    expect(result.data.waypoints[0]).toMatchObject({ identifier: "BALMA", kind: "fix" });
    expect(result.data.waypoints[0]?.magneticVariationDeg).toBeGreaterThan(4);
    expect(result.data.metadata.sources.map((source) => source.dataSource)).toContain(
      "bundled_waypoint_database",
    );
  }, 60_000);

  it("finds US fixes on and off the airways, under North America", async () => {
    // Positions as aviationweather.gov gives them.
    const expected = { HEDRA: [43.6245, -108.2421], EVCIL: [43.5049, -109.5686] };
    for (const [identifier, [latitude = 0, longitude = 0]] of Object.entries(expected)) {
      const result = await getWaypointTool.execute({ identifier, region: "NORTH_AMERICA" });
      const point = result.success ? result.data.waypoints[0] : undefined;
      expect(point).toMatchObject({ identifier, kind: "fix", country: "US" });
      expect(point?.latitude).toBeCloseTo(latitude, 3);
      expect(point?.longitude).toBeCloseTo(longitude, 3);
    }
    const onAirway = await getWaypointTool.execute({ identifier: "MOHAK" });
    expect(onAirway.success && onAirway.data.count).toBe(1);
  });

  it("returns both places when a US fix shares its name with one elsewhere", async () => {
    const result = await getWaypointTool.execute({
      identifier: "ALICE",
      latitude: 33,
      longitude: -88,
    });
    expect(result.success && result.data.waypoints.map((point) => point.country)).toEqual([
      "US",
      "JP",
    ]);
  });

  it("finds every fix of the bundled airways, outside the US too", async () => {
    const { coords, edges } = await loadAirwayGraph();
    const index = await loadWaypointIndex();
    const missing = Object.keys(edges).filter(
      (key) => coords[key] && key.length === 5 && !index.byIdentifier.has(key),
    );
    expect(missing.length).toBeGreaterThan(0);
    for (const identifier of missing.slice(0, 5)) {
      const result = await getWaypointTool.execute({ identifier });
      expect(result.success && result.data.waypoints[0]).toMatchObject({ identifier, kind: "fix" });
    }
  });

  it("lists points within a radius, nearest first, with distance and bearing", async () => {
    const result = await getWaypointTool.execute({
      latitude: 32.0,
      longitude: 34.87,
      radiusNm: 10,
      maxResults: 5,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const distances = result.data.waypoints.map((point) => point.distanceNm ?? Infinity);
    expect(distances).toEqual([...distances].sort((first, second) => first - second));
    expect(distances.every((distance) => distance <= 10)).toBe(true);
    expect(result.data.waypoints.length).toBeLessThanOrEqual(5);
  });

  it("finds Israeli CVFR points only with includeCvfr", async () => {
    const withCvfr = await getWaypointTool.execute({ identifier: "EVLYM", includeCvfr: true });
    const without = await getWaypointTool.execute({ identifier: "EVLYM" });
    expect(withCvfr.success && withCvfr.data.waypoints[0]?.kind).toBe("cvfr");
    expect(without.success).toBe(false);
    if (!without.success) expect(without.error).toMatch(/includeCvfr/);
  });

  it("applies the kind filter", async () => {
    const result = await getWaypointTool.execute({
      latitude: 32.0,
      longitude: 34.87,
      radiusNm: 30,
      kind: "airport",
    });
    expect(result.success && result.data.waypoints.every((point) => point.kind === "airport")).toBe(
      true,
    );
  });

  it("rejects calls without an identifier or a position, and a lone latitude", async () => {
    expect((await getWaypointTool.execute({})).success).toBe(false);
    expect((await getWaypointTool.execute({ latitude: 32 })).success).toBe(false);
    expect((await getWaypointTool.execute({ identifier: "A" })).success).toBe(false);
  });

  it("returns an empty list, with a hint, when nothing is in range", async () => {
    const result = await getWaypointTool.execute({ latitude: -85, longitude: 0, radiusNm: 5 });
    expect(result.success && result.data.count).toBe(0);
    expect(result.success && result.data.notes.join(" ")).toMatch(/larger radiusNm/);
  });
});
