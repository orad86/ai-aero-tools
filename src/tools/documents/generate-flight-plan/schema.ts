import { z } from "zod";

import { EXAMPLE_FLIGHT, flightSchema } from "../shared/flight-schema";

export const generateFlightPlanInput = z.object({
  flight: flightSchema,
  includeSupplementary: z
    .boolean()
    .default(true)
    .describe("Print Field 19 (supplementary information) on the form (default true)"),
});

export type GenerateFlightPlanInput = z.output<typeof generateFlightPlanInput>;

export const GENERATE_FLIGHT_PLAN_EXAMPLE = {
  flight: EXAMPLE_FLIGHT,
} satisfies z.input<typeof generateFlightPlanInput>;
