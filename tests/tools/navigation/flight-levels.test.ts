import { describe, expect, it } from "vitest";

import { cruiseLevelFt, metricLevelFt } from "../../../src/tools/navigation/shared/flight-levels";

describe("cruise levels", () => {
  it("reads flight levels and altitudes in hundreds of feet", () => {
    expect(cruiseLevelFt("F350")).toBe(35_000);
    expect(cruiseLevelFt("A045")).toBe(4_500);
  });

  it("flies China metric levels at their published flight levels (AIP China ENR 1.7)", () => {
    expect(cruiseLevelFt("S1130")).toBe(37_100);
    expect(cruiseLevelFt("S0890")).toBe(29_100);
    expect(cruiseLevelFt("S1250")).toBe(41_100);
    expect(metricLevelFt(8400)).toBe(27_600);
  });

  it("converts metric values outside the table exactly", () => {
    expect(cruiseLevelFt("M0840")).toBe(27_600);
    expect(metricLevelFt(1000)).toBe(3281);
  });

  it("returns null for anything else", () => {
    expect(cruiseLevelFt("VFR")).toBeNull();
    expect(cruiseLevelFt(undefined)).toBeNull();
    expect(cruiseLevelFt("FL350")).toBeNull();
  });
});

describe("polar and antimeridian routes", () => {
  const date = new Date("2026-07-01T00:00:00Z");

  it("gives no magnetic variation in the WMM blackout zone, with a note", async () => {
    const { magneticNotes, routeLeg, variationAt } =
      await import("../../../src/tools/navigation/shared/route-legs");
    // North magnetic pole, about 86N 136E in 2026 (WMM2025).
    expect(variationAt({ latitude: 86, longitude: 136 }, date)).toBeNull();
    expect(variationAt({ latitude: 51.47, longitude: -0.46 }, date)).not.toBeNull();
    const leg = routeLeg(
      {
        from: { identifier: "A", latitude: 85, longitude: 120 },
        to: { identifier: "B", latitude: 86, longitude: 150 },
      },
      { name: "DCT" },
      date,
    );
    expect(leg.magneticCourseDeg).toBeNull();
    expect(leg.trueCourseDeg).toBeGreaterThan(0);
    expect(magneticNotes(date, [leg]).join(" ")).toMatch(/blackout zone/);
  });

  it("measures legs across the antimeridian the short way", async () => {
    const { routeLeg } = await import("../../../src/tools/navigation/shared/route-legs");
    const leg = routeLeg(
      {
        from: { identifier: "W", latitude: 45, longitude: 175 },
        to: { identifier: "E", latitude: 45, longitude: -175 },
      },
      { name: "DCT" },
      date,
    );
    expect(leg.distanceNm).toBeLessThan(500);
  });
});
