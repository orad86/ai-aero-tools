import { describe, expect, it } from "vitest";

import { compareSpeedProfilesTool } from "../../../src/tools/flight-planning/compare-speed-profiles";

const options = [
  { name: "fast", tasKt: 150, fuelFlowPph: 75 },
  { name: "slow", tasKt: 100, fuelFlowPph: 40 },
];
const base = {
  routeDistanceNm: 300,
  trueCourseDeg: 90,
  speedOptions: options,
  fuelOnboardLbs: 300,
  reserveFuelLbs: 45,
};

async function ok(args: Record<string, unknown>) {
  const result = await compareSpeedProfilesTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("compare_speed_profiles", () => {
  it("works out time, fuel and the trade-off in still air", async () => {
    const data = await ok(base);
    // fast: 2 h, 150 lbs; slow: 3 h, 120 lbs
    expect(data.options.map((option) => [option.tripTimeMin, option.tripFuelLbs])).toEqual([
      [120, 150],
      [180, 120],
    ]);
    expect(data.minTime).toBe("fast");
    expect(data.minFuel).toBe("slow");
    expect(data.tradeoff).toEqual({ timeSavedMin: 60, extraFuelLbs: 30, minutesPerLb: 2 });
    expect(data.recommended).toBe("fast");
  });

  it("falls back to least fuel when the fast option eats into the reserve margin", async () => {
    const data = await ok({ ...base, fuelOnboardLbs: 197 });
    // fast lands with 47 (< 45 × 1.1), slow with 77
    expect(data.recommended).toBe("slow");
    expect(data.options[0]?.hasReserve).toBe(true);
    const none = await ok({ ...base, fuelOnboardLbs: 150 });
    expect(none.recommended).toBeNull();
    expect(none.recommendationReason).toContain("fuel stop");
  });

  it("applies the wind triangle, crosswind included", async () => {
    const data = await ok({ ...base, windDirectionDeg: 0, windSpeedKt: 60 });
    // 60 kt from the left at TAS 100: GS = √(100² − 60²) = 80
    expect(data.options[1]?.groundSpeedKt).toBe(80);
  });

  it("fails when the wind stops an option, and rejects half a wind", async () => {
    const stopped = await compareSpeedProfilesTool.execute({
      ...base,
      windDirectionDeg: 90,
      windSpeedKt: 120,
    });
    expect(stopped.success).toBe(false);
    if (!stopped.success) expect(stopped.error).toContain('"slow"');
    const half = await compareSpeedProfilesTool.execute({ ...base, windSpeedKt: 10 });
    expect(half.success).toBe(false);
    if (!half.success) expect(half.error).toContain("give both or neither");
  });
});
