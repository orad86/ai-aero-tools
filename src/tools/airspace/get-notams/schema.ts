import { z } from "zod";

import { icaoSchema } from "../shared/schema";

export const NOTAM_SOURCES = ["auto", "notamify", "notams_online"] as const;

export const getNotamsInput = z.object({
  icao: icaoSchema.describe(
    "ICAO location: an airport (e.g. LLBG, KJFK) or an FIR/UIR (e.g. LLLL, EHAA, EDUU)",
  ),
  preferredSource: z
    .enum(NOTAM_SOURCES)
    .default("auto")
    .describe(
      "Source to try first; the other is tried if it fails. auto = notamify when NOTAMIFY_API_KEY is set, else notams_online",
    ),
});

export type GetNotamsInput = z.output<typeof getNotamsInput>;
