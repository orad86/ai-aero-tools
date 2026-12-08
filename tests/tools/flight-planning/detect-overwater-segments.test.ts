import { describe, expect, it } from "vitest";

import { detectOverwaterSegmentsTool } from "../../../src/tools/flight-planning/detect-overwater-segments";

async function ok(args: Record<string, unknown>) {
  const result = await detectOverwaterSegmentsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

const point = (latitude: number, longitude: number, identifier?: string) => ({
  latitude,
  longitude,
  identifier,
});

describe("detect_overwater_segments", () => {
  it("measures the sea crossing between Israel and Cyprus from real coastlines", async () => {
    const data = await ok({
      routePoints: [
        point(32.0114, 34.8867, "LLBG"),
        point(33.5, 34.0),
        point(34.875, 33.6249, "LCLK"),
      ],
    });
    // LLBG is ~8 NM inland and LCLK sits on the coast: nearly all of the 185 NM is sea.
    expect(data.totalDistanceNm).toBeCloseTo(184.6, 0);
    expect(data.totalOverwaterDistanceNm).toBeGreaterThan(150);
    expect(data.totalOverwaterDistanceNm).toBeLessThanOrEqual(data.totalDistanceNm);
    expect(data.segments).toHaveLength(1);
    expect(data.segments[0]?.waterBody).toBe("Mediterranean Sea");
    expect(data.segments[0]?.startIdentifier).toBe("LLBG");
    expect(data.segments[0]?.endIdentifier).toBe("LCLK");
    expect(data.maxDistanceFromLandNm).toBeGreaterThan(30);
    expect(data.maxDistanceFromLandNm).toBeLessThan(80);
    expect(data.requiresLifeRaftCheck).toBe(data.maxDistanceFromLandNm > 50);
    expect(data.requiresEtopsCheck).toBe(false);
  });

  it("treats a route over Italy as land although it is inside the Mediterranean's box", async () => {
    const data = await ok({
      routePoints: [point(43.81, 11.2, "LIRQ"), point(45.45, 9.28, "LIML")],
    });
    expect(data.hasOverwaterSegments).toBe(false);
    expect(data.totalOverwaterDistanceNm).toBe(0);
    expect(data.recommendations).toEqual([]);
  });

  it("drops crossings shorter than minWaterDistanceNm", async () => {
    const route = [point(32.0114, 34.8867, "LLBG"), point(34.875, 33.6249, "LCLK")];
    const data = await ok({ routePoints: route, minWaterDistanceNm: 500 });
    expect(data.hasOverwaterSegments).toBe(false);
  });

  it("rejects a one-point route and an out-of-range latitude", async () => {
    const result = await detectOverwaterSegmentsTool.execute({ routePoints: [point(95, 0)] });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("routePoints");
    expect(result.error).toContain("latitude");
  });
});
