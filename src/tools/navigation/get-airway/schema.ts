import { z } from "zod";

import { airwaySchema, identifierSchema } from "../shared/schema";

export const getAirwayInput = z.object({
  identifier: airwaySchema.describe("Airway designator, e.g. UL53, M10, L617"),
  throughFix: identifierSchema
    .optional()
    .describe("Fail unless the airway passes through this fix, e.g. BALMA"),
});

export type GetAirwayInput = z.output<typeof getAirwayInput>;
