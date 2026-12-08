import { describe, expect, it } from "vitest";

import { calculateCloudBaseTool } from "../../../src/tools/weather";

async function ok(args: Record<string, unknown>) {
  const result = await calculateCloudBaseTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("calculate_cloud_base", () => {
  it("gives 400 ft per °C of spread, above the station and above sea level", async () => {
    const data = await ok({ temperatureC: 24, dewpointC: 14, fieldElevationFt: 135 });
    expect(data).toMatchObject({ spreadC: 10, cloudBaseFtAgl: 4000, cloudBaseFtMsl: 4140 });
    expect(data.method).toContain("FAA-H-8083-25");
  });

  it("matches the Fahrenheit form of the rule (spread / 4.4 × 1,000 ft)", async () => {
    // 20 °C / 9 °C = 68 °F / 48.2 °F: (19.8 / 4.4) × 1000 = 4,500 ft
    const data = await ok({ temperatureC: 20, dewpointC: 9 });
    expect(data.cloudBaseFtAgl).toBe(4400);
    expect(Math.abs(data.cloudBaseFtAgl - (19.8 / 4.4) * 1000)).toBeLessThan(150);
    expect(data.cloudBaseFtMsl).toBeNull();
  });

  it("warns when the air is nearly saturated", async () => {
    const data = await ok({ temperatureC: 5, dewpointC: 4.5 });
    expect(data.cloudBaseFtAgl).toBe(200);
    expect(data.notes.join(" ")).toContain("close to saturation");
  });

  it("rejects a dew point above the temperature", async () => {
    const result = await calculateCloudBaseTool.execute({ temperatureC: 10, dewpointC: 12 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("dewpointC cannot be higher");
  });
});
