import { describe, expect, it } from "vitest";

import { calculateFuelProfileTool } from "../../../src/tools/flight-planning/calculate-fuel-profile";

const performance = {
  climbRateFpm: 500,
  climbSpeedKt: 90,
  climbFuelFlowPph: 90,
  cruiseSpeedKt: 120,
  cruiseFuelFlowPph: 60,
  descentRateFpm: 500,
  descentSpeedKt: 120,
  descentFuelFlowPph: 30,
};
const base = {
  cruiseAltitudeFt: 6000,
  departureElevationFt: 0,
  destinationElevationFt: 0,
  performance,
};

async function ok(args: Record<string, unknown>) {
  const result = await calculateFuelProfileTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("calculate_fuel_profile", () => {
  it("splits a long route into climb, cruise and descent", async () => {
    const data = await ok({ ...base, routeDistanceNm: 100 });
    // Climb 12 min at 90 kt = 18 NM, 18 lbs; descent 12 min at 120 kt = 24 NM, 6 lbs.
    expect(data.phases.map((phase) => phase.phase)).toEqual(["climb", "cruise", "descent"]);
    expect(data.topOfClimbNm).toBe(18);
    expect(data.topOfDescentNm).toBe(76);
    expect(data.cruiseDistanceNm).toBe(58);
    expect(data.phases[0]?.fuelLbs).toBe(18);
    expect(data.phases[1]?.timeMin).toBe(29); // 58 NM at 120 kt
    expect(data.phases[1]?.fuelLbs).toBe(29);
    expect(data.phases[2]?.fuelLbs).toBe(6);
    expect(data.totalFuelLbs).toBe(53);
    expect(data.isCruiseAltitudeReached).toBe(true);
  });

  it("tops out lower on a short route, and the climb and descent cover the whole route", async () => {
    const data = await ok({ ...base, routeDistanceNm: 21 });
    // a = 0.003, b = 0.004 NM/ft: h = 21 / 0.007 = 3000 ft
    expect(data.topAltitudeFt).toBe(3000);
    expect(data.isCruiseAltitudeReached).toBe(false);
    expect(data.phases.map((phase) => phase.phase)).toEqual(["climb", "descent"]);
    const covered = data.phases.reduce((sum, phase) => sum + phase.distanceNm, 0);
    expect(covered).toBeCloseTo(21, 1);
    expect(data.topOfClimbNm).toBe(data.topOfDescentNm);
    expect(data.explanation).toContain("tops out at 3000 ft");
  });

  it("refuses a cruise altitude below the destination, and a hop too short to climb to it", async () => {
    const low = await calculateFuelProfileTool.execute({
      ...base,
      destinationElevationFt: 7000,
      routeDistanceNm: 100,
    });
    expect(low.success).toBe(false);
    if (!low.success) expect(low.error).toContain("below the departure or destination elevation");
    const steep = await calculateFuelProfileTool.execute({
      ...base,
      cruiseAltitudeFt: 9000,
      destinationElevationFt: 8000,
      routeDistanceNm: 5,
    });
    expect(steep.success).toBe(false);
    if (!steep.success) expect(steep.error).toContain("too short");
  });

  it("flies each cruise segment at its own fuel flow and descends from the last altitude", async () => {
    const data = await ok({
      ...base,
      routeDistanceNm: 100,
      cruiseSegments: [{ fromNm: 40, altitudeFt: 8000, fuelFlowPph: 45 }],
    });
    // climb 18 NM; cruise 18-40 NM at 60 pph; step to 8,000 ft; descent from 8,000 ft:
    // 16 min at 120 kt = 32 NM, so top of descent at 68 NM; cruise 40-68 NM at 45 pph
    expect(data.phases.map((phase) => phase.phase)).toEqual([
      "climb",
      "cruise",
      "cruise",
      "descent",
    ]);
    expect(data.phases[1]).toMatchObject({ distanceNm: 22, fuelLbs: 11, endAltitudeFt: 6000 });
    expect(data.phases[2]).toMatchObject({ distanceNm: 28, fuelLbs: 11, endAltitudeFt: 8000 });
    expect(data.phases[3]).toMatchObject({ startAltitudeFt: 8000, distanceNm: 32, fuelLbs: 8 });
    expect(data.topOfDescentNm).toBe(68);
    expect(data.topAltitudeFt).toBe(8000);
    expect(data.totalFuelLbs).toBe(48);
    expect(data.explanation).toContain("taken as instant");
  });

  it("refuses a cruise segment in the climb, past top of descent or out of order", async () => {
    const fails = async (cruiseSegments: unknown[]) => {
      const result = await calculateFuelProfileTool.execute({
        ...base,
        routeDistanceNm: 100,
        cruiseSegments,
      });
      return result.success ? "" : result.error;
    };
    expect(await fails([{ fromNm: 10, fuelFlowPph: 50 }])).toContain("is in the climb");
    expect(await fails([{ fromNm: 90, fuelFlowPph: 50 }])).toContain("past top of descent");
    expect(
      await fails([
        { fromNm: 50, fuelFlowPph: 50 },
        { fromNm: 40, fuelFlowPph: 50 },
      ]),
    ).toContain("route order");
  });

  it("rejects a zero climb rate", async () => {
    const result = await calculateFuelProfileTool.execute({
      ...base,
      routeDistanceNm: 100,
      performance: { ...performance, climbRateFpm: 0 },
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("climbRateFpm");
  });
});
