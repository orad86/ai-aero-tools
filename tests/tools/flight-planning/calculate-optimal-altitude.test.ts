import { describe, expect, it } from "vitest";

import { calculateOptimalAltitudeTool } from "../../../src/tools/flight-planning/calculate-optimal-altitude";
import { windComponents } from "../../../src/tools/flight-planning/shared/wind";

async function ok(args: Record<string, unknown>) {
  const result = await calculateOptimalAltitudeTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("calculate_optimal_altitude", () => {
  it("picks the level with the best tailwind when no fuel flows are given", async () => {
    const data = await ok({
      trueCourseDeg: 90,
      tasKt: 120,
      levels: [
        { flightLevel: 90, windDirectionDeg: 90, windSpeedKt: 20 }, // headwind
        { flightLevel: 50, windDirectionDeg: 270, windSpeedKt: 20 }, // tailwind
      ],
    });
    expect(data.recommendedFlightLevel).toBe(50);
    expect(data.bestForFuelFlightLevel).toBeNull();
    expect(data.levels.map((level) => level.groundSpeedKt)).toEqual([140, 100]);
    expect(data.levels[0]?.headwindKt).toBe(-20);
  });

  it("counts the crosswind: 60 kt across at TAS 100 gives 80 kt, not 100", async () => {
    const data = await ok({
      trueCourseDeg: 0,
      tasKt: 100,
      levels: [{ flightLevel: 80, windDirectionDeg: 90, windSpeedKt: 60 }],
    });
    expect(data.levels[0]?.groundSpeedKt).toBe(80);
    expect(data.levels[0]?.crosswindKt).toBe(60);
  });

  it("recommends the best NM per pound when fuel flows are given, with trip time and fuel", async () => {
    const data = await ok({
      trueCourseDeg: 90,
      tasKt: 150,
      routeDistanceNm: 300,
      levels: [
        { flightLevel: 60, windDirectionDeg: 0, windSpeedKt: 0, fuelFlowPph: 100 },
        { flightLevel: 120, windDirectionDeg: 0, windSpeedKt: 0, tasKt: 160, fuelFlowPph: 80 },
      ],
    });
    expect(data.recommendedFlightLevel).toBe(120);
    expect(data.bestForSpeedFlightLevel).toBe(120);
    const high = data.levels[1];
    expect(high?.nmPerLb).toBe(2);
    expect(high?.tripTimeMin).toBe(113); // 300 / 160 h
    expect(high?.tripFuelLbs).toBe(150);
  });

  it("goes by ground speed when only some levels give a fuel flow", async () => {
    const data = await ok({
      trueCourseDeg: 90,
      tasKt: 120,
      levels: [
        { flightLevel: 50, windDirectionDeg: 270, windSpeedKt: 30 }, // fastest, no fuel flow
        { flightLevel: 90, windDirectionDeg: 0, windSpeedKt: 0, fuelFlowPph: 50 },
      ],
    });
    expect(data.bestForFuelFlightLevel).toBe(90);
    expect(data.recommendedFlightLevel).toBe(50);
    expect(data.explanation).toContain("Some levels have no fuel flow");
  });

  it("fails when the wind stops progress at every level", async () => {
    const result = await calculateOptimalAltitudeTool.execute({
      trueCourseDeg: 0,
      tasKt: 50,
      levels: [{ flightLevel: 100, windDirectionDeg: 0, windSpeedKt: 80 }],
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("no ground speed");
  });

  it("rejects a fractional flight level and an empty table", async () => {
    const result = await calculateOptimalAltitudeTool.execute({
      trueCourseDeg: 0,
      tasKt: 100,
      levels: [],
    });
    expect(result.success).toBe(false);
    const fractional = await calculateOptimalAltitudeTool.execute({
      trueCourseDeg: 0,
      tasKt: 100,
      levels: [{ flightLevel: 95.5, windDirectionDeg: 0, windSpeedKt: 0 }],
    });
    expect(fractional.success).toBe(false);
    if (!fractional.success) expect(fractional.error).toContain("flightLevel");
  });

  it("wind triangle: no progress once the crosswind reaches TAS", () => {
    expect(
      windComponents({ tasKt: 70, trackDeg: 0, windDirectionDeg: 90, windSpeedKt: 70 })
        .groundSpeedKt,
    ).toBe(0);
  });
});
