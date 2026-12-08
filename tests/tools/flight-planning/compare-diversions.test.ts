import { describe, expect, it } from "vitest";

import { compareDiversionsTool } from "../../../src/tools/flight-planning/compare-diversions";
import { weatherScore } from "../../../src/tools/flight-planning/compare-diversions/scoring";

const LCLK = {
  icao: "LCLK",
  latitude: 34.875,
  longitude: 33.6249,
  longestRunwayFt: 9843,
  hasIls: true,
  hasAtc: true,
};
const LCPH = {
  icao: "LCPH",
  latitude: 34.718,
  longitude: 32.4857,
  longestRunwayFt: 8858,
  hasIls: true,
  hasAtc: true,
};
const SHORT = { icao: "LCRA", latitude: 34.59, longitude: 32.99, longestRunwayFt: 2000 };
const base = {
  latitude: 33.4,
  longitude: 34.2,
  groundSpeedKt: 140,
  fuelRemainingLbs: 250,
  fuelFlowPph: 60,
  reserveFuelLbs: 45,
  minRunwayLengthFt: 3000,
};

async function ok(args: Record<string, unknown>) {
  const result = await compareDiversionsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("compare_diversions", () => {
  it("recommends the nearer of two equal airports and works out fuel on arrival", async () => {
    const data = await ok({ ...base, candidates: [LCPH, LCLK] });
    expect(data.recommended?.icao).toBe("LCLK");
    const lclk = data.options[0];
    expect(lclk?.distanceNm).toBeCloseTo(93.1, 1);
    expect(lclk?.fuelRequiredLbs).toBe(40); // 93.1 NM at 140 kt = 0.665 h × 60 pph
    expect(lclk?.fuelOnArrivalLbs).toBe(250 - lclk!.fuelRequiredLbs);
    expect(data.maxRangeNm).toBe(478); // (250 - 45) / 60 × 140
    expect(data.isEmergencyAdvised).toBe(false);
  });

  it("never recommends an unreachable or short-runway airport, even in an emergency", async () => {
    const lowFuel = { ...base, fuelRemainingLbs: 100, urgency: "emergency" };
    const data = await ok({ ...lowFuel, candidates: [SHORT, LCLK, LCPH] });
    // (100 - 45) / 60 h × 140 kt = 128 NM: LCLK (93 NM) is in range
    expect(data.recommended?.icao).toBe("LCLK");
    const short = data.options.find((option) => option.icao === "LCRA");
    expect(short?.isSuitable).toBe(false);
    expect(short?.warnings.join()).toContain("Runway 2000 ft");
    expect(data.isEmergencyAdvised).toBe(true);
    const stranded = await ok({ ...base, fuelRemainingLbs: 50, candidates: [LCLK] });
    expect(stranded.options[0]?.score).toBe(0);
    expect(stranded.recommended).toBeUndefined();
    expect(stranded.explanation).toContain("No suitable airport");
  });

  it("treats requireIls and weather below minimums as unsuitable", async () => {
    const data = await ok({
      ...base,
      requireIls: true,
      candidates: [
        { ...LCLK, weather: { ceilingFt: 100, visibilitySm: 0.25 } },
        { ...LCPH, hasIls: false },
      ],
    });
    expect(data.hasSuitableOption).toBe(false);
    expect(data.options.find((option) => option.icao === "LCLK")?.warnings.join()).toContain(
      "Ceiling 100 ft",
    );
    expect(data.options.find((option) => option.icao === "LCPH")?.warnings).toContain(
      "No ILS (required)",
    );
  });

  it("weights distance more as urgency rises", async () => {
    const normal = await ok({ ...base, candidates: [LCLK] });
    const emergency = await ok({ ...base, urgency: "emergency", candidates: [LCLK] });
    expect(emergency.options[0]?.scoreBreakdown.distance).toBeGreaterThan(
      normal.options[0]!.scoreBreakdown.distance,
    );
  });

  it("scores weather from the worse of ceiling and visibility, then the trend", () => {
    expect(weatherScore({ ceilingFt: 4000, visibilitySm: 2 })).toBe(0.5);
    expect(weatherScore({ flightCategory: "MVFR", trend: "deteriorating" })).toBeCloseTo(0.5);
    expect(weatherScore(undefined)).toBe(0.6);
  });

  it("rejects an empty candidate list and zero fuel flow", async () => {
    const result = await compareDiversionsTool.execute({ ...base, fuelFlowPph: 0, candidates: [] });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("candidates");
    expect(result.error).toContain("fuelFlowPph");
  });
});
