// Expected figures are ICAO Doc 9365, Manual of All-Weather Operations (third edition, 2013),
// Appendix E: Table E-1 and paragraph 4. docs/rvr-conversion.md explains the method.

import { describe, expect, it } from "vitest";

import { calculateRvrConversionTool } from "../../../src/tools/weather";
import {
  calculateRvrConversion,
  type RvrConversionResult,
} from "../../../src/tools/weather/calculate-rvr-conversion/logic";
import { calculateRvrConversionInput } from "../../../src/tools/weather/calculate-rvr-conversion/schema";

const convert = (input: Record<string, unknown>): RvrConversionResult =>
  calculateRvrConversion(calculateRvrConversionInput.parse(input));

describe("calculate_rvr_conversion: Table E-1, visibility to CMV", () => {
  it.each([
    ["high_intensity", "day", 1.5, 1500],
    ["high_intensity", "night", 2.0, 2000],
    ["other", "day", 1.0, 1000],
    ["other", "night", 1.5, 1500],
    ["none", "day", 1.0, 1000],
  ])("%s lighting by %s: factor %s, 1000 m gives CMV %i m", (lighting, period, factor, cmvM) => {
    const result = convert({ visibilityM: 1000, lighting, period });
    expect(result.factor).toBe(factor);
    expect(result.cmvM).toBe(cmvM);
    expect(result.isConversionPermitted).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it("has no conversion for a runway without lighting at night (not applicable)", () => {
    const result = convert({ visibilityM: 1000, lighting: "none", period: "night" });
    expect(result.factor).toBeNull();
    expect(result.cmvM).toBeNull();
    expect(result.isConversionPermitted).toBe(false);
    expect(result.reasons[0]).toMatch(/not applicable/);
  });
});

describe("calculate_rvr_conversion: RVR minimum to the visibility it needs", () => {
  it.each([
    ["high_intensity", "night", 1500, 750],
    ["high_intensity", "day", 1500, 1000],
    ["other", "night", 1500, 1000],
    ["none", "day", 1200, 1200],
    ["other", "night", 1000, 667], // 666.7 rounded up: a visibility of 666 m would give a CMV of 999 m
  ])("%s lighting by %s: RVR %i m needs %i m", (lighting, period, requiredRvrM, visibilityM) => {
    expect(convert({ requiredRvrM, lighting, period }).minimumVisibilityM).toBe(visibilityM);
  });

  it("refuses a required RVR below 800 m", () => {
    const result = convert({ requiredRvrM: 750, lighting: "high_intensity", period: "night" });
    expect(result.isConversionPermitted).toBe(false);
    expect(result.minimumVisibilityM).toBeNull();
    expect(result.reasons[0]).toMatch(/below 800 m/);
  });

  it("accepts a required RVR of exactly 800 m", () => {
    const result = convert({ requiredRvrM: 800, lighting: "high_intensity", period: "night" });
    expect(result.isConversionPermitted).toBe(true);
    expect(result.minimumVisibilityM).toBe(400);
  });
});

describe("calculate_rvr_conversion: visibility against a minimum", () => {
  it("meets a 1500 m minimum with 1000 m at night under high intensity lighting (CMV 2000 m)", () => {
    const result = convert({
      visibilityM: 1000,
      requiredRvrM: 1500,
      lighting: "high_intensity",
      period: "night",
    });
    expect(result).toMatchObject({ cmvM: 2000, minimumVisibilityM: 750, meetsMinimum: true });
  });

  it("does not meet a 1200 m minimum with 700 m by day (CMV 1050 m)", () => {
    const result = convert({
      visibilityM: 700,
      requiredRvrM: 1200,
      lighting: "high_intensity",
      period: "day",
    });
    expect(result).toMatchObject({ cmvM: 1050, meetsMinimum: false });
  });

  it("gives no verdict against a minimum below 800 m", () => {
    const result = convert({
      visibilityM: 600,
      requiredRvrM: 700,
      lighting: "other",
      period: "night",
    });
    expect(result.cmvM).toBe(900);
    expect(result.meetsMinimum).toBeNull();
    expect(result.isConversionPermitted).toBe(false);
  });
});

describe("calculate_rvr_conversion: conditions and notes", () => {
  it("always lists the conditions of App E, 4 that it cannot check", () => {
    const { conditions } = convert({ visibilityM: 3000, lighting: "other", period: "day" });
    expect(conditions.join(" ")).toMatch(/take-off/);
    expect(conditions.join(" ")).toMatch(/RVR is reported/);
    expect(conditions.join(" ")).toMatch(/RVR more than 1500 m/);
  });

  it("warns that a CMV below 800 m cannot be used", () => {
    const result = convert({ visibilityM: 500, lighting: "other", period: "day" });
    expect(result.cmvM).toBe(500);
    expect(result.notes.join(" ")).toMatch(/CMV is below 800 m/);
  });

  it("names its source and says a CMV is not a measured RVR", () => {
    const result = convert({ visibilityM: 2000, lighting: "other", period: "night" });
    expect(result.method).toMatch(/Doc 9365/);
    expect(result.notes[0]).toMatch(/not a measured RVR/);
  });
});

describe("calculate_rvr_conversion: tool", () => {
  it("runs on its example", async () => {
    const result = await calculateRvrConversionTool.execute(
      calculateRvrConversionTool.meta.example,
    );
    expect(result).toMatchObject({ success: true, data: { cmvM: 2000, meetsMinimum: true } });
  });

  it("needs visibilityM or requiredRvrM", async () => {
    const result = await calculateRvrConversionTool.execute({ lighting: "other", period: "day" });
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/visibilityM, requiredRvrM, or both/);
  });

  it("rejects an unknown lighting value", async () => {
    const result = await calculateRvrConversionTool.execute({
      visibilityM: 1000,
      lighting: "medium",
      period: "day",
    });
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/lighting/);
  });
});
