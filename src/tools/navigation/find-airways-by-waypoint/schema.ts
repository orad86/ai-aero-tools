import { z } from "zod";

import { identifierSchema } from "../shared/schema";

export const findAirwaysByWaypointInput = z.object({
  identifier: identifierSchema.describe("Fix or navaid identifier, e.g. BALMA, KEA"),
});

export type FindAirwaysByWaypointInput = z.output<typeof findAirwaysByWaypointInput>;
