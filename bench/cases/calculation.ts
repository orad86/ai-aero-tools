import * as ref from "../reference";
import type { BenchCase, Expected } from "../types";

const near = (value: number, tolerance: number): Expected => ({ kind: "number", value, tolerance });
const e6b = (
  calculation: string,
  args: Record<string, number>,
  field: string,
): BenchCase["toolCheck"] => ({
  tool: "calculate_e6b",
  args: { calculation, ...args },
  pick: (data) => data[field] as number,
});

const WIND_A = { courseDeg: 73, tasKt: 118, windFromDeg: 341, windKt: 27 };
const WIND_B = { courseDeg: 248, tasKt: 162, windFromDeg: 195, windKt: 38 };
const ISA = "1976 standard atmosphere, computed in bench/reference.ts";

export const calculationCases: BenchCase[] = [
  {
    id: "calc-density-altitude-hot",
    category: "calculation",
    question:
      "Pressure altitude is 6,200 ft and the outside air temperature is 31 °C. What is the density altitude (dry air)?",
    answerFormat: "a number in feet",
    source: `${ISA}. The tolerance accepts the 120 ft per °C rule of thumb.`,
    expected: near(ref.densityAltitudeFt(6200, 31), 300),
    toolCheck: e6b("density_altitude", { pressureAltitudeFt: 6200, oatC: 31 }, "densityAltitudeFt"),
  },
  {
    id: "calc-density-altitude-cold",
    category: "calculation",
    question:
      "Pressure altitude is 1,400 ft and the outside air temperature is -17 °C. What is the density altitude (dry air)?",
    answerFormat: "a number in feet (negative if below sea level)",
    source: `${ISA}. The tolerance accepts the 120 ft per °C rule of thumb.`,
    expected: near(ref.densityAltitudeFt(1400, -17), 300),
    toolCheck: e6b(
      "density_altitude",
      { pressureAltitudeFt: 1400, oatC: -17 },
      "densityAltitudeFt",
    ),
  },
  {
    id: "calc-tas-low",
    category: "calculation",
    question:
      "Calibrated airspeed is 150 kt at a pressure altitude of 12,000 ft, OAT -4 °C. What is the true airspeed?",
    answerFormat: "a number in knots",
    source: "Compressible airspeed equations (bench/reference.ts)",
    expected: near(ref.trueAirspeedKt(150, 12000, -4), 2),
    toolCheck: e6b("true_airspeed", { casKt: 150, pressureAltitudeFt: 12000, oatC: -4 }, "tasKt"),
  },
  {
    id: "calc-tas-high",
    category: "calculation",
    question:
      "A jet flies at 280 kt calibrated airspeed at FL310 with a static air temperature of -38 °C. What is its true airspeed, with compressibility included?",
    answerFormat: "a number in knots",
    source: "Compressible airspeed equations (bench/reference.ts)",
    expected: near(ref.trueAirspeedKt(280, 31000, -38), 3),
    toolCheck: e6b("true_airspeed", { casKt: 280, pressureAltitudeFt: 31000, oatC: -38 }, "tasKt"),
    knownIssue: 54,
  },
  {
    id: "calc-mach",
    category: "calculation",
    question:
      "True airspeed is 437 kt and the static air temperature is -49 °C. What is the Mach number?",
    answerFormat: "a number with three decimals",
    source: "Mach = TAS / speed of sound (bench/reference.ts)",
    expected: near(437 / ref.speedOfSoundKt(-49), 0.004),
    toolCheck: e6b("mach_number", { tasKt: 437, oatC: -49 }, "mach"),
  },
  {
    id: "calc-pressure-altitude",
    category: "calculation",
    question:
      "The field elevation is 2,350 ft and the QNH is 991 hPa. What is the pressure altitude?",
    answerFormat: "a number in feet",
    source: `${ISA}. The tolerance accepts 27 to 30 ft per hPa.`,
    expected: near(ref.pressureAltitudeFt(2350, 991), 55),
    toolCheck: e6b(
      "pressure_altitude",
      { fieldElevationFt: 2350, qnhHpa: 991 },
      "pressureAltitudeFt",
    ),
  },
  {
    id: "calc-ground-speed",
    category: "calculation",
    question:
      "True course 073°, true airspeed 118 kt, wind from 341° true at 27 kt. What is the ground speed?",
    answerFormat: "a number in knots",
    source: "Wind triangle (bench/reference.ts)",
    expected: near(ref.windTriangle(WIND_A).groundSpeedKt, 1.5),
    toolCheck: e6b(
      "wind_correction",
      { trueCourseDeg: 73, tasKt: 118, windDirectionDeg: 341, windSpeedKt: 27 },
      "groundSpeedKt",
    ),
  },
  {
    id: "calc-heading",
    category: "calculation",
    question:
      "True course 248°, true airspeed 162 kt, wind from 195° true at 38 kt. What true heading holds the course?",
    answerFormat: "a number in degrees",
    source: "Wind triangle (bench/reference.ts)",
    expected: {
      kind: "number",
      value: ref.windTriangle(WIND_B).headingDeg,
      tolerance: 1.2,
      isBearing: true,
    },
    toolCheck: e6b(
      "wind_correction",
      { trueCourseDeg: 248, tasKt: 162, windDirectionDeg: 195, windSpeedKt: 38 },
      "trueHeadingDeg",
    ),
  },
  {
    id: "calc-crosswind",
    category: "calculation",
    question:
      "The runway heading is 214° and the wind is from 260° at 23 kt, both in degrees true. What is the crosswind component?",
    answerFormat: "a number in knots",
    source: "Trigonometry (bench/reference.ts)",
    expected: near(ref.crosswindKt(214, 260, 23), 0.7),
    toolCheck: e6b(
      "crosswind_component",
      { runwayHeadingDeg: 214, windDirectionDeg: 260, windSpeedKt: 23 },
      "crosswindKt",
    ),
  },
  {
    id: "calc-sunset",
    category: "calculation",
    question:
      "At what time UTC is sunset on 21 December 2026 at latitude 40.6399, longitude -73.7787 (sea level)?",
    answerFormat: "minutes after 00:00 UTC, as a whole number (for example 13:05 is 785)",
    source: "Sunrise equation, a different method from the tool's (bench/reference.ts)",
    expected: near(ref.sunEventUtcMin("sunset", "2026-12-21", [40.6399, -73.7787]), 3),
    toolCheck: {
      tool: "get_sunrise_sunset",
      args: { latitude: 40.6399, longitude: -73.7787, date: "2026-12-21" },
      pick: (data) => utcMinutes(data.sunsetUtc as string),
    },
  },
  {
    id: "calc-sunrise-southern",
    category: "calculation",
    question:
      "At what time UTC is sunrise at latitude -33.946, longitude 18.602 (sea level) on 15 March 2026?",
    answerFormat: "minutes after 00:00 UTC, as a whole number (for example 13:05 is 785)",
    source: "Sunrise equation, a different method from the tool's (bench/reference.ts)",
    expected: near(ref.sunEventUtcMin("sunrise", "2026-03-15", [-33.946, 18.602]), 3),
    toolCheck: {
      tool: "get_sunrise_sunset",
      args: { latitude: -33.946, longitude: 18.602, date: "2026-03-15" },
      pick: (data) => utcMinutes(data.sunriseUtc as string),
    },
  },
  {
    id: "calc-off-course",
    category: "calculation",
    question:
      "You are 4 NM off course after flying 48 NM, with 80 NM to go. By the 1-in-60 rule, what total heading change takes you straight to the destination?",
    answerFormat: "a number in degrees",
    source: "1-in-60 rule: 4 x 60 / 48 + 4 x 60 / 80",
    expected: near((4 * 60) / 48 + (4 * 60) / 80, 0.5),
    toolCheck: e6b(
      "off_course_correction",
      { distanceOffCourseNm: 4, distanceFlownNm: 48, distanceRemainingNm: 80 },
      "totalCorrectionDeg",
    ),
  },
];

function utcMinutes(iso: string): number {
  const date = new Date(iso);
  return date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
}
