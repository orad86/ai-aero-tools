import { describe, expect, it } from "vitest";

import {
  calculateE6bTool,
  E6B_CALCULATIONS,
} from "../../../src/tools/flight-planning/calculate-e6b";

async function ok(args: Record<string, unknown>) {
  const result = await calculateE6bTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

async function fails(args: Record<string, unknown>) {
  const result = await calculateE6bTool.execute(args);
  expect(result.success).toBe(false);
  return result.success ? "" : result.error;
}

describe("calculate_e6b", () => {
  it("offers twelve calculations", () => {
    expect(E6B_CALCULATIONS).toHaveLength(12);
    expect(calculateE6bTool.definition.function.parameters.required).toEqual(["calculation"]);
  });

  describe("altitude", () => {
    it("density altitude: hot and high (PA 5000 ft, 30 °C ≈ 8000 ft)", async () => {
      const data = await ok({
        calculation: "density_altitude",
        pressureAltitudeFt: 5000,
        oatC: 30,
      });
      expect(data.densityAltitudeFt).toBeGreaterThan(7800);
      expect(data.densityAltitudeFt).toBeLessThan(8200);
      expect(data.isaDeviationC).toBeCloseTo(24.9, 1);
    });

    it("pressure altitude equals elevation at standard pressure, in hPa or inHg", async () => {
      expect(
        (await ok({ calculation: "pressure_altitude", fieldElevationFt: 1200, qnhHpa: 1013.25 }))
          .pressureAltitudeFt,
      ).toBe(1200);
      const inHg = await ok({
        calculation: "pressure_altitude",
        fieldElevationFt: 1200,
        qnhInHg: 29.92,
      });
      expect(inHg.pressureAltitudeFt).toBeCloseTo(1200, -1);
    });

    it("true altitude is lower than indicated in cold air", async () => {
      const data = await ok({
        calculation: "true_altitude",
        indicatedAltitudeFt: 10_000,
        oatC: -20,
        qnhHpa: 1013.25,
      });
      expect(data.trueAltitudeFt).toBeLessThan(10_000);
    });

    it("names a missing input with an example", async () => {
      expect(await fails({ calculation: "density_altitude", pressureAltitudeFt: 5000 })).toBe(
        "density_altitude needs oatC. Example: oatC: 30",
      );
      expect(await fails({ calculation: "pressure_altitude", fieldElevationFt: 1200 })).toMatch(
        /qnhHpa or qnhInHg/,
      );
    });
  });

  describe("airspeed", () => {
    it("TAS exceeds CAS at altitude, with a Mach number", async () => {
      const data = await ok({
        calculation: "true_airspeed",
        casKt: 120,
        pressureAltitudeFt: 8000,
        oatC: -5,
      });
      expect(data.tasKt).toBeGreaterThan(130);
      expect(data.mach).toBeGreaterThan(0.18);
    });

    it("includes compressibility: 280 kt CAS at FL310 and -38 °C is 452 kt TAS, Mach 0.757", async () => {
      const inputs = { pressureAltitudeFt: 31000, oatC: -38 };
      const data = await ok({ calculation: "true_airspeed", casKt: 280, ...inputs });
      expect(data).toMatchObject({ tasKt: 452, mach: 0.757 });
      const back = await ok({ calculation: "calibrated_airspeed", tasKt: 452, ...inputs });
      expect(back.casKt).toBe(280);
    });

    it("explains why a supersonic airspeed is refused", async () => {
      expect(
        await fails({
          calculation: "true_airspeed",
          casKt: 450,
          pressureAltitudeFt: 40000,
          oatC: -56.5,
        }),
      ).toMatch(/subsonic flight only/);
    });

    it("CAS is below TAS at altitude", async () => {
      const data = await ok({
        calculation: "calibrated_airspeed",
        tasKt: 145,
        pressureAltitudeFt: 8000,
        oatC: -5,
      });
      expect(data.casKt).toBeLessThan(145);
    });

    it("Mach from TAS and temperature (speed of sound ≈ 608 kt at -30 °C: 38.97 × √T(K))", async () => {
      const data = await ok({ calculation: "mach_number", tasKt: 250, oatC: -30 });
      expect(data.speedOfSoundKt).toBeCloseTo(608, 0);
      expect(data.mach).toBeCloseTo(0.41, 2);
    });
  });

  describe("wind", () => {
    it("runway 27 with wind 310/15: 11.5 kt headwind, 9.6 kt crosswind from the right", async () => {
      const data = await ok({
        calculation: "crosswind_component",
        runwayHeadingDeg: 270,
        windDirectionDeg: 310,
        windSpeedKt: 15,
      });
      expect(data.headwindKt).toBeCloseTo(11.5, 1);
      expect(data.crosswindKt).toBeCloseTo(9.6, 1);
      expect(data.explanation).toContain("RWY 27");
    });

    it("a wind from behind is a negative headwind", async () => {
      const data = await ok({
        calculation: "crosswind_component",
        runwayHeadingDeg: 270,
        windDirectionDeg: 90,
        windSpeedKt: 10,
      });
      expect(data.headwindKt).toBeCloseTo(-10, 1);
    });

    it("wind correction: TC 090, TAS 120, wind 360/20 → WCA -10°, GS 118 kt", async () => {
      const data = await ok({
        calculation: "wind_correction",
        trueCourseDeg: 90,
        tasKt: 120,
        windDirectionDeg: 360,
        windSpeedKt: 20,
      });
      expect(data).toMatchObject({
        windCorrectionAngleDeg: -10,
        groundSpeedKt: 118,
        trueHeadingDeg: 80,
      });
    });

    it("gives the real ground speed into a strong headwind, and refuses an impossible triangle", async () => {
      const data = await ok({
        calculation: "wind_correction",
        trueCourseDeg: 90,
        tasKt: 100,
        windDirectionDeg: 90,
        windSpeedKt: 60,
      });
      expect(data.groundSpeedKt).toBe(40);
      expect(
        await fails({
          calculation: "wind_correction",
          trueCourseDeg: 90,
          tasKt: 100,
          windDirectionDeg: 90,
          windSpeedKt: 120,
        }),
      ).toMatch(/headwind is not less than TAS/);
    });

    it("off-course correction follows the 1-in-60 rule", async () => {
      const data = await ok({
        calculation: "off_course_correction",
        distanceOffCourseNm: 2,
        distanceFlownNm: 60,
        distanceRemainingNm: 40,
      });
      expect(data).toMatchObject({
        trackErrorDeg: 2,
        correctionToDestinationDeg: 3,
        totalCorrectionDeg: 5,
      });
    });
  });

  describe("planning", () => {
    it("fuel and endurance: 150 NM at 120 kt, 10/h, 40 available", async () => {
      const data = await ok({
        calculation: "fuel_endurance",
        distanceNm: 150,
        groundSpeedKt: 120,
        fuelFlowPerHr: 10,
        fuelAvailable: 40,
      });
      expect(data).toMatchObject({
        timeHr: 1.25,
        timeMin: 75,
        fuelUsed: 12.5,
        enduranceHr: 4,
        rangeNm: 480,
      });
    });

    it("solves distance from time and speed", async () => {
      expect(
        (await ok({ calculation: "fuel_endurance", timeHr: 2, groundSpeedKt: 120 })).distanceNm,
      ).toBe(240);
    });

    it("needs two of time, distance and speed", async () => {
      expect(await fails({ calculation: "fuel_endurance", distanceNm: 150 })).toMatch(
        /two of timeHr, distanceNm and groundSpeedKt/,
      );
    });

    it("top of descent: 3000 ft at 500 fpm and 120 kt is 12 NM, 6 min", async () => {
      const data = await ok({
        calculation: "climb_descent_planning",
        altitudeChangeFt: -3000,
        verticalRateFpm: 500,
        groundSpeedKt: 120,
      });
      expect(data).toMatchObject({ direction: "descent", distanceNm: 12, timeMin: 6 });
    });

    it("required climb rate over a distance", async () => {
      const data = await ok({
        calculation: "climb_descent_planning",
        altitudeChangeFt: 3000,
        distanceNm: 12,
        groundSpeedKt: 120,
      });
      expect(data).toMatchObject({ direction: "climb", verticalRateFpm: 500 });
    });

    it("converts temperatures both ways", async () => {
      expect(await ok({ calculation: "temperature_conversion", temperatureC: 20 })).toMatchObject({
        fahrenheit: 68,
      });
      expect(await ok({ calculation: "temperature_conversion", temperatureF: 68 })).toMatchObject({
        celsius: 20,
      });
      expect(await fails({ calculation: "temperature_conversion" })).toMatch(
        /temperatureC or temperatureF/,
      );
    });
  });

  describe("validation", () => {
    it("rejects an unknown calculation and out-of-range values, listing each", async () => {
      expect(await fails({ calculation: "unknown_mode" })).toMatch(/calculation/);
      const error = await fails({
        calculation: "density_altitude",
        pressureAltitudeFt: 90_000,
        oatC: 400,
      });
      expect(error).toContain("pressureAltitudeFt");
      expect(error).toContain("oatC");
    });
  });
});
