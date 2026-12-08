import { z } from "zod";

export const calculateCloudBaseInput = z
  .object({
    temperatureC: z
      .number()
      .min(-60)
      .max(60)
      .describe("Surface air temperature, °C (e.g. METAR temperatureC)"),
    dewpointC: z.number().min(-80).max(60).describe("Surface dew point, °C (e.g. METAR dewpointC)"),
    fieldElevationFt: z
      .number()
      .min(-1500)
      .max(15_000)
      .optional()
      .describe("Elevation of the observing station, feet MSL; adds cloudBaseFtMsl to the result"),
  })
  .refine((input) => input.dewpointC <= input.temperatureC, {
    error: "dewpointC cannot be higher than temperatureC",
    path: ["dewpointC"],
  });

export type CalculateCloudBaseInput = z.output<typeof calculateCloudBaseInput>;
