import { z } from "zod";

export const E6B_CALCULATIONS = [
  "density_altitude",
  "pressure_altitude",
  "true_airspeed",
  "calibrated_airspeed",
  "mach_number",
  "crosswind_component",
  "wind_correction",
  "fuel_endurance",
  "true_altitude",
  "off_course_correction",
  "climb_descent_planning",
  "temperature_conversion",
] as const;

export type E6bCalculation = (typeof E6B_CALCULATIONS)[number];

const altitude = (description: string) =>
  z.number().min(-2000).max(60_000).optional().describe(description);
const speed = (description: string) => z.number().min(0).max(2000).optional().describe(description);
const bearing = (description: string) =>
  z.number().min(0).max(360).optional().describe(description);
const distance = (description: string) =>
  z.number().min(0).max(20_000).optional().describe(description);

export const calculateE6bInput = z.object({
  calculation: z
    .enum(E6B_CALCULATIONS)
    .describe("Which calculation to run. Each needs the inputs listed in the tool description."),
  fieldElevationFt: altitude("Field elevation, feet MSL"),
  pressureAltitudeFt: altitude("Pressure altitude, feet"),
  indicatedAltitudeFt: altitude("Indicated altitude (altimeter reading), feet"),
  altitudeChangeFt: z
    .number()
    .min(-60_000)
    .max(60_000)
    .optional()
    .describe("Altitude change, feet (positive climb, negative descent)"),
  oatC: z.number().min(-100).max(60).optional().describe("Outside air temperature, °C"),
  qnhHpa: z.number().min(850).max(1100).optional().describe("Altimeter setting (QNH), hPa"),
  qnhInHg: z
    .number()
    .min(25)
    .max(32.5)
    .optional()
    .describe("Altimeter setting (QNH), inches of mercury"),
  casKt: speed("Calibrated airspeed, knots"),
  tasKt: speed("True airspeed, knots"),
  groundSpeedKt: speed("Ground speed, knots"),
  runwayHeadingDeg: bearing("Runway heading, degrees true"),
  trueCourseDeg: bearing("True course, degrees"),
  windDirectionDeg: bearing("Direction the wind blows from, degrees true"),
  windSpeedKt: z.number().min(0).max(300).optional().describe("Wind speed, knots"),
  fuelFlowPerHr: z
    .number()
    .positive()
    .max(100_000)
    .optional()
    .describe("Fuel flow per hour, in any unit (gal, lb, L); results use the same unit"),
  fuelAvailable: z
    .number()
    .min(0)
    .max(1_000_000)
    .optional()
    .describe("Usable fuel, in the same unit as fuelFlowPerHr"),
  timeHr: z
    .number()
    .positive()
    .max(48)
    .optional()
    .describe("Time, decimal hours (1.5 = 1 h 30 min)"),
  distanceNm: distance("Distance, nautical miles"),
  verticalRateFpm: z
    .number()
    .positive()
    .max(20_000)
    .optional()
    .describe("Climb or descent rate, feet per minute"),
  distanceOffCourseNm: distance("Distance off the planned course, nautical miles"),
  distanceFlownNm: z
    .number()
    .positive()
    .max(20_000)
    .optional()
    .describe("Distance flown so far, nautical miles"),
  distanceRemainingNm: z
    .number()
    .positive()
    .max(20_000)
    .optional()
    .describe("Distance remaining to the destination, nautical miles"),
  temperatureC: z.number().min(-100).max(150).optional().describe("Temperature to convert, °C"),
  temperatureF: z.number().min(-150).max(300).optional().describe("Temperature to convert, °F"),
});

export type CalculateE6bInput = z.output<typeof calculateE6bInput>;

/** Every result names its calculation and explains it in one sentence. */
export interface E6bResult {
  calculation: E6bCalculation;
  explanation: string;
  [field: string]: unknown;
}
