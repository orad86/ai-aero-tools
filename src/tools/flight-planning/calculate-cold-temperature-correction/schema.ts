import { z } from "zod";

/** Most altitudes one call corrects: an approach chart has a handful (IF, FAF, step-downs, MDA, missed approach). */
export const MAX_ALTITUDES = 20;

const altitude = z.object({
  label: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .optional()
    .describe("What the altitude is, e.g. IF, FAF, MDA, missed approach"),
  altitudeFt: z
    .number()
    .min(-1500)
    .max(40_000)
    .describe("Published minimum altitude, feet MSL (QNH), e.g. a DA, MDA or segment altitude"),
});

export const calculateColdTemperatureCorrectionInput = z.object({
  aerodromeTemperatureC: z
    .number()
    .min(-70)
    .max(50)
    .describe(
      "Temperature reported at the altimeter setting source (normally the aerodrome), °C, e.g. METAR temperatureC",
    ),
  aerodromeElevationFt: z
    .number()
    .min(-1500)
    .max(15_000)
    .describe(
      "Elevation of the altimeter setting source and temperature reporting point (normally the aerodrome), feet MSL",
    ),
  altitudes: z
    .array(altitude)
    .min(1)
    .max(MAX_ALTITUDES)
    .describe("Published minimum altitudes to correct, feet MSL"),
});

export type CalculateColdTemperatureCorrectionInput = z.output<
  typeof calculateColdTemperatureCorrectionInput
>;
export type MinimumAltitude = CalculateColdTemperatureCorrectionInput["altitudes"][number];
