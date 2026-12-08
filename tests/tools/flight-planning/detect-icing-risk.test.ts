import { describe, expect, it } from "vitest";

import { detectIcingRiskTool } from "../../../src/tools/flight-planning/detect-icing-risk";
import { temperatureAt } from "../../../src/tools/flight-planning/detect-icing-risk/temperature";
import { detectIcingRiskInput } from "../../../src/tools/flight-planning/detect-icing-risk/schema";

async function ok(args: Record<string, unknown>) {
  const result = await detectIcingRiskTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

const stratus = { baseFt: 5000, topFt: 11000, coverage: "bkn" };

describe("detect_icing_risk", () => {
  it("finds moderate clear icing in cloud just above the freezing level", async () => {
    // Freezing level 6000 ft: the cloud spans +2 to -10 °C on the standard lapse rate.
    const data = await ok({
      freezingLevelFt: 6000,
      cloudLayers: [stratus],
      cruiseAltitudeFt: 9000,
    });
    expect(data.overallRisk).toBe("moderate");
    expect(data.icingLayers[0]?.iceType).toBe("clear");
    expect(data.cruiseTemperatureC).toBeCloseTo(-5.9, 1);
    expect(data.isAircraftCapable).toBe(false);
    expect(data.exitAltitudes).toEqual({ belowFt: 5000, aboveFt: 12000 });
  });

  it("clears a FIKI aircraft for moderate icing but nobody for freezing rain", async () => {
    const fiki = await ok({ freezingLevelFt: 6000, cloudLayers: [stratus], iceProtection: "fiki" });
    expect(fiki.isAircraftCapable).toBe(true);
    const rain = await ok({
      freezingLevelFt: 6000,
      cloudLayers: [stratus],
      iceProtection: "fiki",
      precipitationType: "freezing_rain",
    });
    expect(rain.overallRisk).toBe("severe");
    expect(rain.icingLayers[0]?.iceType).toBe("sld");
    expect(rain.isAircraftCapable).toBe(false);
  });

  it("reports freezing rain below a warm cloud layer", async () => {
    // Warm nose aloft: the cloud is above 0 °C, the rain freezes in the cold air beneath it.
    const data = await ok({
      freezingLevelFt: 3000,
      cloudLayers: [{ baseFt: 6000, topFt: 9000, coverage: "ovc" }],
      temperatureProfile: [
        { altitudeFt: 0, temperatureC: -3 },
        { altitudeFt: 6000, temperatureC: 3 },
        { altitudeFt: 9000, temperatureC: 1 },
      ],
      precipitationType: "freezing_rain",
    });
    expect(data.overallRisk).toBe("severe");
    expect(data.icingLayers).toEqual([
      expect.objectContaining({ baseFt: 0, topFt: 3000, iceType: "sld", intensity: "severe" }),
    ]);
    expect(data.isAircraftCapable).toBe(false);
  });

  it("ignores warm cloud, glaciated cloud and few coverage", async () => {
    const data = await ok({
      freezingLevelFt: 12_000,
      cloudLayers: [
        { baseFt: 3000, topFt: 8000, coverage: "ovc" },
        { baseFt: 8000, topFt: 11000, coverage: "few" },
      ],
      temperatureProfile: [
        { altitudeFt: 0, temperatureC: 20 },
        { altitudeFt: 40_000, temperatureC: -60 },
      ],
    });
    expect(data.overallRisk).toBe("none");
    expect(data.recommendations).toEqual([]);
    const cold = await ok({
      freezingLevelFt: 0,
      cloudLayers: [{ baseFt: 25_000, topFt: 30_000, coverage: "ovc" }],
    });
    expect(cold.overallRisk).toBe("none"); // below -40 °C
  });

  it("raises convective cloud to moderate and adds PIREPs outside cloud layers", async () => {
    const data = await ok({
      freezingLevelFt: 2000,
      cloudLayers: [{ baseFt: 12_000, topFt: 14_000, coverage: "sct", cloudType: "tcu" }],
      pireps: [{ altitudeFt: 5000, intensity: "light", iceType: "rime", location: "LLHA" }],
    });
    expect(data.icingLayers).toHaveLength(2);
    expect(data.icingLayers[0]?.reason).toContain("PIREP");
    expect(data.icingLayers[1]?.intensity).toBe("moderate");
    expect(data.icingLayers[1]?.reason).toContain("convective");
  });

  it("interpolates the temperature profile and falls back to the lapse rate outside it", () => {
    const input = detectIcingRiskInput.parse({
      freezingLevelFt: 5000,
      cloudLayers: [],
      temperatureProfile: [
        { altitudeFt: 4000, temperatureC: 4 },
        { altitudeFt: 8000, temperatureC: -4 },
      ],
    });
    expect(temperatureAt(input, 6000)).toBe(0);
    expect(temperatureAt(input, 10_000)).toBeCloseTo(-9.9, 1);
  });

  it("rejects a cloud top below its base and an unknown protection level", async () => {
    const result = await detectIcingRiskTool.execute({
      freezingLevelFt: 5000,
      cloudLayers: [{ baseFt: 8000, topFt: 6000, coverage: "ovc" }],
      iceProtection: "known_ice",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("topFt must not be below baseFt");
    expect(result.error).toContain("iceProtection");
  });
});
