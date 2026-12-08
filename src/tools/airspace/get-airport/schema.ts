import { z } from "zod";

import { icaoSchema } from "../shared/schema";

export const getAirportInput = z.object({
  icao: icaoSchema.describe("Airport ICAO code, e.g. LLBG, EGLL, KJFK"),
});

export type GetAirportInput = z.output<typeof getAirportInput>;
