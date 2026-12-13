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

describe("calculate_pet between en-route alternates", () => {
  // along the equator from 0° to 40°E; three alternates 2° north of it
  const route = [
    { latitude: 0, longitude: 0, identifier: "DEP" },
    { latitude: 0, longitude: 40, identifier: "DST" },
  ];
  const alternates = [
    { identifier: "AAA", latitude: 2, longitude: 5 },
    { identifier: "BBB", latitude: 2, longitude: 20 },
    { identifier: "CCC", latitude: 2, longitude: 35 },
  ];
  const scenarios = [
    { name: "all engines", groundSpeedOnwardKt: 480, groundSpeedBackKt: 480, fuelFlowPph: 20000 },
    { name: "engine out", groundSpeedOnwardKt: 380, groundSpeedBackKt: 400, fuelFlowPph: 24000 },
  ];

  it("finds the point equally far in time from each pair, one per scenario", async () => {
    const data = await ok({ routePoints: route, alternates, scenarios });
    expect(data.etps.map((etp) => [etp.from, etp.to])).toEqual([
      ["AAA", "BBB"],
      ["BBB", "CCC"],
    ]);
    const [allEngines, engineOut] = data.etps[0]?.scenarios ?? [];
    // equal ground speeds: halfway between 5°E and 20°E, 12.5°E (750 NM along the equator)
    expect(allEngines?.position.longitude).toBeCloseTo(12.5, 1);
    expect(allEngines?.distanceBackNm).toBeCloseTo(allEngines?.distanceOnwardNm ?? 0, 0);
    // slower onward: the point moves toward the next airport, and both times stay equal
    expect(engineOut?.position.longitude).toBeGreaterThan(12.5);
    const onwardMin = ((engineOut?.distanceOnwardNm ?? 0) / 380) * 60;
    expect(engineOut?.timeMin).toBeCloseTo(onwardMin, 0);
    expect(((engineOut?.fuelLbs ?? 0) / 24000) * 60).toBeCloseTo(engineOut?.timeMin ?? 0, 0);
    expect(data.etps[0]?.criticalScenario).toBe("engine out");
  });

  it("keeps the departure-to-destination PET and returns it as the one ETP without alternates", async () => {
    const data = await ok({ routePoints: route, scenarios });
    expect(data.etps).toHaveLength(1);
    expect(data.etps[0]).toMatchObject({ from: "DEP", to: "DST" });
    expect(data.distanceFromDepartureNm).toBe(data.etps[0]?.scenarios[0]?.distanceFromDepartureNm);
  });

  it("refuses alternates out of route order, and a call with no speeds", async () => {
    const reversed = await calculatePetTool.execute({
      routePoints: route,
      alternates: [...alternates].reverse(),
      scenarios,
    });
    expect(reversed.success).toBe(false);
    if (!reversed.success) expect(reversed.error).toContain("route order");
    const none = await calculatePetTool.execute({ routePoints: route });
    expect(none.success).toBe(false);
    if (!none.success) expect(none.error).toContain("or scenarios");
  });

  it("names the alternate that adds nothing when the other is nearer all along", async () => {
    const result = await calculatePetTool.execute({
      routePoints: route,
      alternates: [alternates[0], { identifier: "FAR", latitude: 60, longitude: 20 }],
      scenarios,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain("AAA is nearer in time all along the route");
      expect(result.error).toContain("Leave FAR out");
    }
  });
});
