import { describe, expect, it } from "vitest";

import { calculatePetTool } from "../../../src/tools/flight-planning/calculate-pet";
import { distanceNm } from "../../../src/utils/geodesy";

const LLBG = { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" };
const LCLK = { latitude: 34.875, longitude: 33.6249, identifier: "LCLK" };
const LGAV = { latitude: 37.9364, longitude: 23.9445, identifier: "LGAV" };

async function ok(args: Record<string, unknown>) {
  const result = await calculatePetTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("calculate_pet", () => {
  it("sits at the midpoint in still air", async () => {
    const data = await ok({
      routePoints: [LLBG, LCLK],
      groundSpeedOutboundKt: 150,
      groundSpeedInboundKt: 150,
    });
    expect(data.percentAlongRoute).toBe(50);
    expect(data.timeToDestinationMin).toBe(data.timeToDepartureMin);
    expect(data.totalDistanceNm).toBeCloseTo(distanceNm(LLBG, LCLK), 0);
  });

  it("moves toward the destination with a headwind outbound: D × GS_in / (GS_out + GS_in)", async () => {
    const data = await ok({
      routePoints: [LLBG, LCLK],
      groundSpeedOutboundKt: 120,
      groundSpeedInboundKt: 180,
    });
    expect(data.distanceFromDepartureNm).toBeCloseTo((data.totalDistanceNm * 180) / 300, 0);
    expect(data.percentAlongRoute).toBeCloseTo(60, 0);
  });

  it("finds the position on the right leg of a multi-leg route and names the nearest point", async () => {
    const data = await ok({
      routePoints: [LLBG, LCLK, LGAV],
      groundSpeedOutboundKt: 150,
      groundSpeedInboundKt: 150,
    });
    const firstLeg = distanceNm(LLBG, LCLK);
    expect(data.distanceFromDepartureNm).toBeGreaterThan(firstLeg); // past Larnaca
    expect(data.nearestIdentifier).toBe("LCLK");
    expect(data.position.longitude).toBeLessThan(LCLK.longitude);
  });

  it("rejects a one-point route and a zero ground speed", async () => {
    const result = await calculatePetTool.execute({
      routePoints: [LLBG],
      groundSpeedOutboundKt: 0,
      groundSpeedInboundKt: 150,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("routePoints");
    expect(result.error).toContain("groundSpeedOutboundKt");
  });
});
