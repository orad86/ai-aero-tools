// calculate_e6b: the E6B flight computer's twelve calculations.

import { defineTool } from "../../define-tool";
import { calculateE6bInput, type E6bCalculation, type E6bResult } from "./schema";
import type { ModeTable } from "./require-input";
import { densityAltitudeMode, pressureAltitudeMode, trueAltitudeMode } from "./altitude-modes";
import { calibratedAirspeedMode, machNumberMode, trueAirspeedMode } from "./speed-modes";
import { crosswindComponentMode, offCourseCorrectionMode, windCorrectionMode } from "./wind-modes";
import {
  climbDescentPlanningMode,
  fuelEnduranceMode,
  temperatureConversionMode,
} from "./planning-modes";

const MODES: ModeTable = {
  density_altitude: densityAltitudeMode,
  pressure_altitude: pressureAltitudeMode,
  true_airspeed: trueAirspeedMode,
  calibrated_airspeed: calibratedAirspeedMode,
  mach_number: machNumberMode,
  crosswind_component: crosswindComponentMode,
  wind_correction: windCorrectionMode,
  fuel_endurance: fuelEnduranceMode,
  true_altitude: trueAltitudeMode,
  off_course_correction: offCourseCorrectionMode,
  climb_descent_planning: climbDescentPlanningMode,
  temperature_conversion: temperatureConversionMode,
};

const DESCRIPTION = [
  "E6B flight computer. Pick `calculation` and give its inputs:",
  "density_altitude (pressureAltitudeFt, oatC);",
  "pressure_altitude (fieldElevationFt, qnhHpa or qnhInHg);",
  "true_airspeed (casKt, pressureAltitudeFt, oatC);",
  "calibrated_airspeed (tasKt, pressureAltitudeFt, oatC);",
  "mach_number (tasKt, oatC);",
  "crosswind_component (runwayHeadingDeg, windDirectionDeg, windSpeedKt);",
  "wind_correction (trueCourseDeg, tasKt, windDirectionDeg, windSpeedKt);",
  "fuel_endurance (two of timeHr, distanceNm, groundSpeedKt; optional fuelFlowPerHr, fuelAvailable in any one unit);",
  "true_altitude (indicatedAltitudeFt, oatC, qnhHpa or qnhInHg);",
  "off_course_correction (distanceOffCourseNm, distanceFlownNm, distanceRemainingNm; 1-in-60 rule);",
  "climb_descent_planning (altitudeChangeFt and two of verticalRateFpm, distanceNm, groundSpeedKt);",
  "temperature_conversion (temperatureC or temperatureF).",
  "Returns the computed values in camelCase with units (e.g. densityAltitudeFt, groundSpeedKt) and a one-line explanation.",
].join(" ");

export const calculateE6bTool = defineTool({
  name: "calculate_e6b",
  description: DESCRIPTION,
  input: calculateE6bInput,
  example: {
    calculation: "wind_correction",
    trueCourseDeg: 90,
    tasKt: 120,
    windDirectionDeg: 360,
    windSpeedKt: 20,
  },
  run: (input): E6bResult => {
    const calculation: E6bCalculation = input.calculation;
    return { calculation, ...MODES[calculation](input) };
  },
});

export { calculateE6bInput, E6B_CALCULATIONS } from "./schema";
export type { CalculateE6bInput, E6bCalculation, E6bResult } from "./schema";
