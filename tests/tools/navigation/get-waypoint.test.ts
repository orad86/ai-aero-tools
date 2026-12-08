import { describe, expect, it } from "vitest";

import { getWaypointTool } from "../../../src/tools/navigation";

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
