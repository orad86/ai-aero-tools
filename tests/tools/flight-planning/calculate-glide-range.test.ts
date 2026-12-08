import { describe, expect, it } from "vitest";

import { calculateGlideRangeTool } from "../../../src/tools/flight-planning/calculate-glide-range";
import { windFactor } from "../../../src/tools/flight-planning/calculate-glide-range/logic";

const position = { latitude: 32.5, longitude: 34.95 };
const LLHZ = { icao: "LLHZ", latitude: 32.1803, longitude: 34.8347, elevationFt: 115 };
const LLHA = { icao: "LLHA", latitude: 32.8094, longitude: 35.0431, elevationFt: 28 };

async function ok(args: Record<string, unknown>) {
  const result = await calculateGlideRangeTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("calculate_glide_range", () => {
  it("gives height × ratio in still air, and no glide time without a glide speed", async () => {
    const data = await ok({ ...position, altitudeFt: 6076.12, glideRatio: 10 });
    expect(data.stillAirRangeNm).toBe(10);
    expect(data.glideTimeMin).toBeNull();
    expect(data.rangeWithWindNm).toBeNull();
    expect(data.reachableAirports).toEqual([]);
  });

  it("splits airports by reach using the height above each field", async () => {
    const data = await ok({ ...position, altitudeFt: 6000, glideRatio: 9, airports: [LLHA, LLHZ] });
    // 6000 ft × 9 = 8.9 NM: LLHA (~19 NM) and LLHZ (~20 NM) are both out of reach
    expect(data.reachableAirports).toHaveLength(0);
    expect(data.unreachableAirports.map((airport) => airport.icao)).toEqual(["LLHA", "LLHZ"]);
    const high = await ok({ ...position, altitudeFt: 15_000, glideRatio: 9, airports: [LLHZ] });
    expect(high.nearestReachable?.icao).toBe("LLHZ");
    expect(high.nearestReachable?.arrivalHeightFt).toBeGreaterThan(0);
    expect(high.nearestReachable?.headwindKt).toBeNull();
  });

  it("stretches the glide downwind and shortens it into wind", async () => {
    const data = await ok({
      ...position,
      altitudeFt: 6000,
      glideRatio: 9,
      bestGlideSpeedKt: 70,
      windDirectionDeg: 0,
      windSpeedKt: 14,
      airports: [{ ...LLHZ }],
    });
    // GS/TAS: into wind 56/70 = 0.8, downwind 84/70 = 1.2
    expect(data.rangeWithWindNm?.intoWindNm).toBeCloseTo(data.stillAirRangeNm * 0.8, 1);
    expect(data.rangeWithWindNm?.downwindNm).toBeCloseTo(data.stillAirRangeNm * 1.2, 1);
    expect(data.glideTimeMin).toBe(8); // 8.9 NM at 70 kt
    expect(data.unreachableAirports[0]?.headwindKt).toBe(-13); // LLHZ bears ~196°: 14 × cos 196° tailwind
  });

  it("makes no progress when the crosswind matches the airspeed", () => {
    expect(windFactor({ directionDeg: 90, speedKt: 70, tasKt: 70 }, 0)).toBe(0);
    expect(windFactor({ directionDeg: 0, speedKt: 80, tasKt: 70 }, 0)).toBe(0);
  });

  it("rejects wind without a glide speed, and half a wind", async () => {
    const noSpeed = await calculateGlideRangeTool.execute({
      ...position,
      altitudeFt: 6000,
      glideRatio: 9,
      windDirectionDeg: 270,
      windSpeedKt: 15,
    });
    expect(noSpeed.success).toBe(false);
    if (!noSpeed.success) expect(noSpeed.error).toContain("bestGlideSpeedKt");
    const half = await calculateGlideRangeTool.execute({
      ...position,
      altitudeFt: 6000,
      glideRatio: 9,
      windSpeedKt: 15,
      bestGlideSpeedKt: 70,
    });
    expect(half.success).toBe(false);
    if (!half.success) expect(half.error).toContain("give both or neither");
  });

  it("rejects a negative altitude and a zero glide ratio", async () => {
    const result = await calculateGlideRangeTool.execute({
      ...position,
      altitudeFt: -10,
      glideRatio: 0,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("altitudeFt");
    expect(result.error).toContain("glideRatio");
  });
});
