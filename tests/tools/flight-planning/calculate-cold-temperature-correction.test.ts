// Expected figures are ICAO Doc 8168 (PANS-OPS) Volume III (first edition, 2018), Section 2,
// Chapter 4: Table 2-4-1 b) and the 4.3.1 rule of thumb. docs/cold-temperature-correction.md
// explains the method.

import { describe, expect, it } from "vitest";

import { calculateColdTemperatureCorrectionTool } from "../../../src/tools/flight-planning";
import {
  calculateColdTemperatureCorrection,
  coldTemperatureCorrectionFt,
  type ColdTemperatureCorrectionResult,
} from "../../../src/tools/flight-planning/calculate-cold-temperature-correction/logic";
import { calculateColdTemperatureCorrectionInput } from "../../../src/tools/flight-planning/calculate-cold-temperature-correction/schema";

const correct = (input: Record<string, unknown>): ColdTemperatureCorrectionResult =>
  calculateColdTemperatureCorrection(calculateColdTemperatureCorrectionInput.parse(input));

/** One altitude at `heightFt` above a sea-level aerodrome: the case Table 2-4-1 tabulates. */
const seaLevelCorrection = (temperatureC: number, heightFt: number) =>
  correct({
    aerodromeTemperatureC: temperatureC,
    aerodromeElevationFt: 0,
    altitudes: [{ altitudeFt: heightFt }],
  }).altitudes[0]?.correctionFt;

// Table 2-4-1 b): "Values to be added by the pilot to minimum promulgated heights/altitudes (ft)",
// aerodrome at sea level, heights above the altimeter setting source in feet.
const TABLE_HEIGHTS_FT = [
  200, 300, 400, 500, 600, 700, 800, 900, 1000, 1500, 2000, 3000, 4000, 5000,
];
const TABLE_2_4_1_B: [number, number[]][] = [
  [0, [20, 20, 30, 30, 40, 40, 50, 50, 60, 90, 120, 170, 230, 280]],
  [-10, [20, 30, 40, 50, 60, 70, 80, 90, 100, 150, 200, 290, 390, 490]],
  [-20, [30, 50, 60, 70, 90, 100, 120, 130, 140, 210, 280, 420, 570, 710]],
  [-30, [40, 60, 80, 100, 120, 140, 150, 170, 190, 280, 380, 570, 760, 950]],
  [-40, [50, 80, 100, 120, 150, 170, 190, 220, 240, 360, 480, 720, 970, 1210]],
  [-50, [60, 90, 120, 150, 180, 210, 240, 270, 300, 450, 590, 890, 1190, 1500]],
];

describe("calculate_cold_temperature_correction: ICAO Table 2-4-1 b)", () => {
  it.each(TABLE_2_4_1_B)("reproduces the %i °C row", (temperatureC, row) => {
    const computed = TABLE_HEIGHTS_FT.map((heightFt) => seaLevelCorrection(temperatureC, heightFt));
    expect(computed).toEqual(row);
  });
});

describe("calculate_cold_temperature_correction: the 4.3.1 rule of thumb", () => {
  // "an approximate correction is 4 per cent height increase for every 10°C below standard
  // temperature ... This is safe for all altimeter setting source altitudes for temperatures above –15°C."
  it("is never smaller than the equation from -15 °C up, at any source elevation to 10,000 ft", () => {
    for (let elevationFt = 0; elevationFt <= 10_000; elevationFt += 500) {
      const isaC = 15 - 0.00198 * elevationFt;
      for (let temperatureC = -15; temperatureC < isaC; temperatureC += 1) {
        for (let heightFt = 100; heightFt <= 5000; heightFt += 100) {
          const ruleOfThumbFt = (heightFt * 0.04 * (isaC - temperatureC)) / 10;
          const exactFt = coldTemperatureCorrectionFt(heightFt, temperatureC, elevationFt);
          expect(exactFt).toBeLessThanOrEqual(ruleOfThumbFt + 1e-9);
        }
      }
    }
  });

  it("falls short of the equation in colder air, which is why the table exists (4.3.2)", () => {
    const ruleOfThumbFt = (1000 * 0.04 * 45) / 10; // sea level, -30 °C: ISA-45
    expect(coldTemperatureCorrectionFt(1000, -30, 0)).toBeGreaterThan(ruleOfThumbFt);
  });
});

describe("calculate_cold_temperature_correction: an approach at an elevated aerodrome", () => {
  const result = correct({
    aerodromeTemperatureC: -20,
    aerodromeElevationFt: 2000,
    altitudes: [
      { label: "IF", altitudeFt: 5000 },
      { label: "FAF", altitudeFt: 3500 },
      { label: "MDA", altitudeFt: 2460 },
      { label: "Missed approach", altitudeFt: 6000 },
    ],
  });

  it("works from the ISA deviation at the aerodrome", () => {
    expect(result.isaTemperatureC).toBe(11);
    expect(result.isaDeviationC).toBe(-31);
    expect(result.isCorrectionRequired).toBe(true);
  });

  it("corrects every altitude by its height above the aerodrome, rounded up to 10 ft", () => {
    expect(result.altitudes).toEqual([
      // 3000 ft above: 369.5 ft
      {
        label: "IF",
        altitudeFt: 5000,
        heightAboveAerodromeFt: 3000,
        correctionFt: 370,
        correctedAltitudeFt: 5370,
      },
      // 1500 ft above: 183.7 ft
      {
        label: "FAF",
        altitudeFt: 3500,
        heightAboveAerodromeFt: 1500,
        correctionFt: 190,
        correctedAltitudeFt: 3690,
      },
      // 460 ft above: 56.1 ft
      {
        label: "MDA",
        altitudeFt: 2460,
        heightAboveAerodromeFt: 460,
        correctionFt: 60,
        correctedAltitudeFt: 2520,
      },
      // 4000 ft above: 494.6 ft
      {
        label: "Missed approach",
        altitudeFt: 6000,
        heightAboveAerodromeFt: 4000,
        correctionFt: 500,
        correctedAltitudeFt: 6500,
      },
    ]);
  });

  it("is smaller than the sea-level table, which PANS-OPS calls conservative at higher aerodromes", () => {
    // Table 2-4-1 b), -20 °C, 1500 ft: 210 ft
    expect(result.altitudes[1]?.correctionFt).toBeLessThan(210);
  });

  it("names the segments to correct, the 20 % of MOC guidance and baro-VNAV", () => {
    expect(result.notes.join(" ")).toMatch(/missed approach/);
    expect(result.notes.join(" ")).toMatch(/20 %/);
    expect(result.notes.join(" ")).toMatch(/Baro-VNAV/);
    expect(result.method).toMatch(/4\.3\.3/);
  });
});

describe("calculate_cold_temperature_correction: edge cases", () => {
  it("changes nothing at or above ISA", () => {
    const result = correct({
      aerodromeTemperatureC: 25,
      aerodromeElevationFt: 135,
      altitudes: [{ altitudeFt: 2000 }],
    });
    expect(result.isCorrectionRequired).toBe(false);
    expect(result.altitudes[0]).toMatchObject({
      correctionFt: 0,
      correctedAltitudeFt: 2000,
      label: null,
    });
    expect(result.notes[0]).toMatch(/cold only/);
  });

  it("changes nothing at exactly ISA", () => {
    expect(coldTemperatureCorrectionFt(1000, 15 - 0.00198 * 5000, 5000)).toBe(0);
  });

  it("leaves an altitude at or below the aerodrome alone, with a note", () => {
    const result = correct({
      aerodromeTemperatureC: -30,
      aerodromeElevationFt: 1000,
      altitudes: [{ label: "Field", altitudeFt: 1000 }, { altitudeFt: 1500 }],
    });
    expect(result.altitudes.map((entry) => entry.correctionFt)).toEqual([0, 90]); // 500 ft above: 88.3 ft
    expect(result.notes.join(" ")).toMatch(/not corrected: Field/);
  });

  it("flags heights and setting sources outside the 5 % accuracy range of 4.3.3", () => {
    const result = correct({
      aerodromeTemperatureC: -25,
      aerodromeElevationFt: 11_000,
      altitudes: [{ label: "MSA", altitudeFt: 17_000 }],
    });
    expect(result.notes.join(" ")).toMatch(/above 10000 ft/);
    expect(result.notes.join(" ")).toMatch(/More than 5000 ft above the setting source \(MSA\)/);
  });
});

describe("calculate_cold_temperature_correction: tool", () => {
  it("runs on its example", async () => {
    const result = await calculateColdTemperatureCorrectionTool.execute(
      calculateColdTemperatureCorrectionTool.meta.example,
    );
    expect(result.success).toBe(true);
  });

  it("rejects an empty altitude list and an impossible temperature, with the problems named", async () => {
    const result = await calculateColdTemperatureCorrectionTool.execute({
      aerodromeTemperatureC: -90,
      aerodromeElevationFt: 0,
      altitudes: [],
    });
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/aerodromeTemperatureC/);
    expect(result.error).toMatch(/altitudes/);
  });

  it("rejects more than 20 altitudes", () => {
    const altitudes = Array.from({ length: 21 }, (_, index) => ({
      altitudeFt: 1000 + index * 100,
    }));
    expect(
      calculateColdTemperatureCorrectionInput.safeParse({
        aerodromeTemperatureC: -10,
        aerodromeElevationFt: 0,
        altitudes,
      }).success,
    ).toBe(false);
  });
});
