import { describe, it, expect } from "vitest";
import {
  isaTemperatureC,
  isaPressureHpa,
  pressureAltitude,
  densityAltitude,
  trueAltitude,
  tasFromCas,
  casFromTas,
  machNumber,
  speedOfSoundKt,
  windCorrection,
  crosswindComponents,
  offCourseCorrection,
  climbDescentPlanning,
  celsiusToFahrenheit,
  fahrenheitToCelsius,
  inhgToHpa,
} from "../../src/utils/atmosphere";

describe("atmosphere utilities", () => {
  // ── ISA Standard Atmosphere ─────────────────────────────────────

  describe("isaTemperatureC", () => {
    it("returns 15°C at sea level", () => {
      expect(isaTemperatureC(0)).toBe(15);
    });

    it("returns approximately 5°C at 5000 ft", () => {
      expect(isaTemperatureC(5000)).toBeCloseTo(5.1, 0);
    });

    it("returns approximately -35°C at FL250", () => {
      expect(isaTemperatureC(25000)).toBeCloseTo(-34.5, 0);
    });

    it("returns -56.5°C above the tropopause (FL360+)", () => {
      expect(isaTemperatureC(36090)).toBe(-56.5);
      expect(isaTemperatureC(45000)).toBe(-56.5);
    });

    it("returns correct value at tropopause boundary", () => {
      // At 36089 ft, should be just above -56.5°C
      const temp = isaTemperatureC(36089);
      expect(temp).toBeCloseTo(-56.5, 0);
    });
  });

  describe("isaPressureHpa", () => {
    it("returns 1013.25 hPa at sea level", () => {
      expect(isaPressureHpa(0)).toBeCloseTo(1013.25, 1);
    });

    it("returns approximately 843 hPa at 5000 ft", () => {
      expect(isaPressureHpa(5000)).toBeCloseTo(843, 0);
    });

    it("returns approximately 697 hPa at 10000 ft", () => {
      expect(isaPressureHpa(10000)).toBeCloseTo(697, 0);
    });

    it("returns approximately 227 hPa at FL360", () => {
      expect(isaPressureHpa(36000)).toBeCloseTo(227, 0);
    });

    it("decreases above the tropopause", () => {
      const p36 = isaPressureHpa(36089);
      const p45 = isaPressureHpa(45000);
      expect(p45).toBeLessThan(p36);
      expect(p45).toBeGreaterThan(0);
    });
  });

  // ── Altitude Calculations ─────────────────────────────────────

  describe("pressureAltitude", () => {
    it("equals field elevation when QNH is standard", () => {
      expect(pressureAltitude(1200, 1013.25)).toBe(1200);
    });

    it("increases when QNH is below standard", () => {
      // 1013.25 - 1000 = 13.25 hPa × 30 = 397.5 ft higher
      expect(pressureAltitude(1200, 1000)).toBe(1598);
    });

    it("decreases when QNH is above standard", () => {
      expect(pressureAltitude(1200, 1020)).toBe(998);
    });
  });

  describe("densityAltitude", () => {
    it("equals pressure altitude at ISA conditions", () => {
      // At PA 5000, ISA temp ≈ 5.1°C
      const isaTemp = isaTemperatureC(5000);
      expect(densityAltitude(5000, isaTemp)).toBe(5000);
    });

    it("increases in hot weather (hot and high scenario)", () => {
      // PA 5000 ft, OAT 30°C: ISA+25, so DA ≈ 5000 + 120*25 = 8000
      const da = densityAltitude(5000, 30);
      expect(da).toBeGreaterThan(7500);
      expect(da).toBeLessThan(8500);
    });

    it("decreases in cold weather", () => {
      // PA 5000 ft, OAT -10°C: ISA-15, so DA ≈ 5000 - 120*15 = 3200
      const da = densityAltitude(5000, -10);
      expect(da).toBeLessThan(5000);
    });
  });

  describe("trueAltitude", () => {
    it("equals indicated altitude at ISA temperature", () => {
      const isaTemp = isaTemperatureC(10000);
      const ta = trueAltitude(10000, isaTemp, 1013.25);
      expect(ta).toBeCloseTo(10000, -1);
    });

    it("is lower than indicated in cold air", () => {
      const ta = trueAltitude(10000, -30, 1013.25);
      expect(ta).toBeLessThan(10000);
    });

    it("is higher than indicated in warm air", () => {
      const ta = trueAltitude(10000, 10, 1013.25);
      expect(ta).toBeGreaterThan(10000);
    });
  });

  // ── Airspeed Conversions ──────────────────────────────────────

  describe("tasFromCas / casFromTas", () => {
    it("TAS > CAS at altitude", () => {
      const tas = tasFromCas(120, 8000, -5);
      expect(tas).toBeGreaterThan(120);
    });

    it("TAS ≈ CAS at sea level ISA", () => {
      const tas = tasFromCas(120, 0, 15);
      expect(tas).toBeCloseTo(120, 0);
    });

    it("round-trips CAS → TAS → CAS", () => {
      const cas = 120;
      const pa = 8000;
      const oat = -5;
      const tas = tasFromCas(cas, pa, oat);
      const casBack = casFromTas(tas, pa, oat);
      expect(casBack).toBeCloseTo(cas, 0);
    });

    it("TAS increases with altitude for same CAS", () => {
      const tas5000 = tasFromCas(120, 5000, isaTemperatureC(5000));
      const tas10000 = tasFromCas(120, 10000, isaTemperatureC(10000));
      expect(tas10000).toBeGreaterThan(tas5000);
    });

    // Worked by hand from qc/P0 = (1 + 0.2 (CAS/a0)²)^3.5 - 1 and M = √(5((qc/P + 1)^(1/3.5) - 1)).
    it("includes compressibility at jet speeds", () => {
      expect(tasFromCas(280, 31000, -38)).toBe(452);
      expect(casFromTas(452, 31000, -38)).toBe(280);
    });

    it("keeps CAS equal to TAS at sea level ISA at any subsonic speed", () => {
      for (const kt of [0, 100, 250, 450, 600]) {
        expect(tasFromCas(kt, 0, 15)).toBe(kt);
        expect(casFromTas(kt, 0, 15)).toBe(kt);
      }
    });

    it("refuses supersonic airspeeds in both directions", () => {
      expect(() => tasFromCas(450, 40000, -56.5)).toThrow(/subsonic flight only/);
      expect(() => casFromTas(700, 40000, -56.5)).toThrow(/Mach 1\.22.*subsonic/);
    });
  });

  describe("machNumber", () => {
    it("returns correct Mach at known values", () => {
      // At -56.5°C (FL360+), speed of sound ≈ 573 kt
      // 286 kt TAS → Mach ≈ 0.5
      const mach = machNumber(286, -56.5);
      expect(mach).toBeCloseTo(0.5, 1);
    });

    it("increases with TAS for same OAT", () => {
      expect(machNumber(300, -20)).toBeGreaterThan(machNumber(200, -20));
    });
  });

  describe("speedOfSoundKt", () => {
    it("returns ~661 kt at sea level ISA", () => {
      expect(speedOfSoundKt(15)).toBeCloseTo(661, 0);
    });

    it("returns ~574 kt at -56.5°C", () => {
      expect(speedOfSoundKt(-56.5)).toBeCloseTo(574, 0);
    });
  });

  // ── Wind Triangle ─────────────────────────────────────────────

  describe("windCorrection", () => {
    it("returns zero WCA with no wind", () => {
      const result = windCorrection(90, 120, 0, 0);
      expect(Math.abs(result.wca)).toBe(0);
      expect(result.gs).toBe(120);
      expect(result.th).toBe(90);
    });

    it("reduces ground speed with direct headwind", () => {
      // TC 090, wind FROM 090 (headwind)
      const result = windCorrection(90, 120, 90, 20);
      expect(result.gs).toBeLessThan(120);
      expect(Math.abs(result.wca)).toBe(0); // No crosswind
    });

    it("increases ground speed with direct tailwind", () => {
      // TC 090, wind FROM 270 (tailwind)
      const result = windCorrection(90, 120, 270, 20);
      expect(result.gs).toBeGreaterThan(120);
      expect(Math.abs(result.wca)).toBe(0);
    });

    it("applies wind correction for crosswind", () => {
      // TC 090, wind FROM 180 (crosswind from south)
      const result = windCorrection(90, 120, 180, 20);
      expect(result.wca).not.toBe(0);
      expect(result.th).not.toBe(90);
    });

    it("gives the real ground speed into a strong headwind (no clamping)", () => {
      // TAS 100 into a 60 kt headwind: 40 kt over the ground
      expect(windCorrection(90, 100, 90, 60).gs).toBe(40);
    });

    it("throws when the headwind is not less than TAS", () => {
      expect(() => windCorrection(90, 100, 90, 200)).toThrow(/headwind is not less than TAS/);
    });

    it("throws when the crosswind component is not less than TAS", () => {
      expect(() => windCorrection(90, 100, 180, 150)).toThrow(/No heading holds this course/);
    });
  });

  describe("crosswindComponents", () => {
    it("returns full headwind when wind is on the nose", () => {
      const { headwind, crosswind } = crosswindComponents(270, 270, 15);
      expect(headwind).toBeCloseTo(15, 0);
      expect(crosswind).toBeCloseTo(0, 0);
    });

    it("returns full tailwind when wind is behind", () => {
      const { headwind } = crosswindComponents(270, 90, 15);
      expect(headwind).toBeCloseTo(-15, 0);
    });

    it("returns full crosswind at 90° angle", () => {
      // Wind from 360 on RWY 27 → 90° off to the right
      const { headwind, crosswind } = crosswindComponents(270, 360, 15);
      expect(Math.abs(headwind)).toBeLessThan(1);
      expect(Math.abs(crosswind)).toBeCloseTo(15, 0);
    });

    it("handles RWY 27 with wind 310/15 correctly", () => {
      // 40° off nose → headwind ≈ 11.5, crosswind ≈ 9.6
      const { headwind, crosswind } = crosswindComponents(270, 310, 15);
      expect(headwind).toBeCloseTo(11.5, 0);
      expect(crosswind).toBeCloseTo(9.6, 0);
    });

    it("positive crosswind = from right", () => {
      // Wind from 280 on RWY 27 → slightly from right
      const { crosswind } = crosswindComponents(270, 280, 10);
      expect(crosswind).toBeGreaterThan(0);
    });
  });

  // ── Off-Course Correction ─────────────────────────────────────

  describe("offCourseCorrection", () => {
    it("calculates 1-in-60 rule correctly", () => {
      // 2 NM off after 60 NM flown → 2° track error
      const result = offCourseCorrection(2, 60, 40);
      expect(result.trackErrorDeg).toBe(2);
      expect(result.correctionToDestDeg).toBe(3);
      expect(result.totalCorrectionDeg).toBe(5);
    });

    it("calculates 1° per NM at 60 NM", () => {
      const result = offCourseCorrection(1, 60, 60);
      expect(result.trackErrorDeg).toBe(1);
    });

    it("throws for zero distance flown", () => {
      expect(() => offCourseCorrection(2, 0, 40)).toThrow();
    });

    it("throws for zero distance remaining", () => {
      expect(() => offCourseCorrection(2, 60, 0)).toThrow();
    });
  });

  // ── Climb/Descent Planning ────────────────────────────────────

  describe("climbDescentPlanning", () => {
    it("computes distance and time from rate + GS", () => {
      // 3000 ft descent at 500 fpm, GS 120 kt
      const result = climbDescentPlanning({
        altitudeChangeFt: -3000,
        verticalRateFpm: 500,
        groundSpeedKt: 120,
      });
      expect(result.timeMinutes).toBe(6);
      expect(result.distanceNm).toBe(12);
      expect(result.verticalRateFpm).toBe(500);
    });

    it("computes rate from distance + GS", () => {
      // 3000 ft in 12 NM at GS 120
      const result = climbDescentPlanning({
        altitudeChangeFt: 3000,
        distanceNm: 12,
        groundSpeedKt: 120,
      });
      expect(result.verticalRateFpm).toBe(500);
    });

    it("computes GS from rate + distance (implied)", () => {
      const result = climbDescentPlanning({
        altitudeChangeFt: 3000,
        verticalRateFpm: 500,
        distanceNm: 12,
      });
      expect(result.timeMinutes).toBe(6);
    });

    it("returns gradient in degrees and ft/NM", () => {
      const result = climbDescentPlanning({
        altitudeChangeFt: 3000,
        verticalRateFpm: 500,
        groundSpeedKt: 120,
      });
      expect(result.gradientDeg).toBeGreaterThan(0);
      expect(result.gradientFtPerNm).toBe(250);
    });

    it("throws when insufficient parameters", () => {
      expect(() => climbDescentPlanning({ altitudeChangeFt: 3000, groundSpeedKt: 120 })).toThrow();
    });
  });

  // ── Temperature Conversion ────────────────────────────────────

  describe("celsiusToFahrenheit / fahrenheitToCelsius", () => {
    it("converts 0°C to 32°F", () => {
      expect(celsiusToFahrenheit(0)).toBe(32);
    });

    it("converts 100°C to 212°F", () => {
      expect(celsiusToFahrenheit(100)).toBe(212);
    });

    it("converts 32°F to 0°C", () => {
      expect(fahrenheitToCelsius(32)).toBe(0);
    });

    it("converts -40 to -40 (intersection)", () => {
      expect(celsiusToFahrenheit(-40)).toBe(-40);
      expect(fahrenheitToCelsius(-40)).toBe(-40);
    });

    it("round-trips correctly", () => {
      expect(fahrenheitToCelsius(celsiusToFahrenheit(20))).toBeCloseTo(20, 0);
    });
  });

  // ── QNH Conversion ───────────────────────────────────────────

  describe("inhgToHpa", () => {
    it("converts 29.92 inHg to ≈1013.25 hPa", () => {
      expect(inhgToHpa(29.92)).toBeCloseTo(1013.25, 0);
    });

    it("converts 30.00 inHg to ≈1015.9 hPa", () => {
      expect(inhgToHpa(30.0)).toBeCloseTo(1015.9, 0);
    });
  });
});
