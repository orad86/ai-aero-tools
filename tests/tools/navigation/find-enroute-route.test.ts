import { beforeAll, describe, expect, it } from "vitest";

import { loadAirwayGraph } from "../../../src/data/loaders";
import { findEnrouteRouteTool } from "../../../src/tools/navigation";

beforeAll(() => loadAirwayGraph(), 60_000);

describe("find_enroute_route", () => {
  it("routes airport to airport over airways, joined by direct legs", async () => {
    const result = await findEnrouteRouteTool.execute({
      waypoints: ["LCLK", "LGAV"],
      cruiseAltitudeFt: 35_000,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const { legs, routeString, totalDistanceNm, waypoints } = result.data;
    expect(result.data.isDirectFallback).toBe(false);
    expect(legs[0]).toMatchObject({ from: "LCLK", via: "DCT" });
    expect(legs.at(-1)).toMatchObject({ to: "LGAV", via: "DCT" });
    expect(routeString).toMatch(/^LCLK DCT \w+ .* DCT LGAV$/);
    expect(waypoints).toHaveLength(legs.length + 1);
    expect(totalDistanceNm).toBeCloseTo(
      legs.reduce((sum, leg) => sum + leg.distanceNm, 0),
      0,
    );
    // The great-circle distance LCLK-LGAV is about 520 nm; an airway route is never shorter.
    expect(totalDistanceNm).toBeGreaterThan(500);
    for (const leg of legs) {
      expect(leg.trueCourseDeg).toBeGreaterThanOrEqual(1);
      expect(leg.trueCourseDeg).toBeLessThanOrEqual(360);
      expect(leg.magneticCourseDeg).not.toBeNull();
    }
  });

  it("chains several points in order", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["LCLK", "BALMA", "LLBG"] });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.waypoints.map((point) => point.identifier)).toContain("BALMA");
  });

  it("falls back to a direct leg, with a note, where the graph has no path", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["KJFK", "KLAX"] });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.isDirectFallback).toBe(true);
    expect(result.data.routeString).toBe("KJFK DCT KLAX");
    expect(result.data.notes.join(" ")).toMatch(/flown direct/);
  });

  it("fails clearly for an unknown point", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["LCLK", "QQQQQ"] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/Unknown point QQQQQ/);
  });

  it("rejects one point, the same point twice in a row, and an unknown airway type", async () => {
    expect((await findEnrouteRouteTool.execute({ waypoints: ["LCLK"] })).success).toBe(false);
    expect((await findEnrouteRouteTool.execute({ waypoints: ["LCLK", "LCLK"] })).success).toBe(
      false,
    );
    expect(
      (await findEnrouteRouteTool.execute({ waypoints: ["LCLK", "LGAV"], airwayTypes: ["magic"] }))
        .success,
    ).toBe(false);
  });
});
