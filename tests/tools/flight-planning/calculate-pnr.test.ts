import { describe, expect, it } from "vitest";

import { calculatePnrTool } from "../../../src/tools/flight-planning/calculate-pnr";

const route = [
  { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
  { latitude: 34.875, longitude: 33.6249, identifier: "LCLK" },
];
const base = {
  routePoints: route,
  groundSpeedOutboundKt: 120,
  groundSpeedInboundKt: 100,
  fuelFlowOutboundPph: 50,
  fuelFlowInboundPph: 50,
  reserveFuelLbs: 45,
};

async function ok(args: Record<string, unknown>) {
  const result = await calculatePnrTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("calculate_pnr", () => {
  it("places the PNR on the route when fuel is short, with zero margin there", async () => {
    const data = await ok({ ...base, fuelOnboardLbs: 120 });
    // (120 − 45) / (50/120 + 50/100) = 81.8 NM
    expect(data.pnrDistanceNm).toBeCloseTo(81.8, 1);
    expect(data.pnrBeyondDestination).toBe(false);
    expect(data.distanceFromDepartureNm).toBeCloseTo(data.pnrDistanceNm, 1);
    expect(Math.abs(data.marginLbs)).toBeLessThanOrEqual(1);
    expect(data.explanation).toContain("Beyond it");
  });

  it("says so when the PNR lies beyond the destination", async () => {
    const data = await ok({ ...base, fuelOnboardLbs: 300 });
    expect(data.pnrBeyondDestination).toBe(true);
    expect(data.pnrDistanceNm).toBeGreaterThan(data.totalDistanceNm);
    expect(data.distanceFromDepartureNm).toBe(data.totalDistanceNm);
    expect(data.marginLbs).toBeGreaterThan(0);
    expect(data.explanation).toContain("lies beyond the destination");
  });

  it("refuses fuel on board at or below the reserve", async () => {
    const result = await calculatePnrTool.execute({ ...base, fuelOnboardLbs: 40 });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error).toContain("fuelOnboardLbs must exceed reserveFuelLbs");
  });

  it("rejects negative fuel and zero fuel flow", async () => {
    const result = await calculatePnrTool.execute({
      ...base,
      fuelOnboardLbs: -1,
      fuelFlowInboundPph: 0,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("fuelOnboardLbs");
    expect(result.error).toContain("fuelFlowInboundPph");
  });
});
