import { z } from "zod";

import { icaoSchema } from "../shared/schema";

export const NOTAM_SOURCES = ["auto", "skylink", "notamify"] as const;

export const getNotamsInput = z.object({
  icao: icaoSchema.describe(
    "ICAO location: an airport (e.g. LLBG, KJFK) or an FIR/UIR (e.g. LLLL, EHAA, EDUU)",
  ),
  preferredSource: z
    .enum(NOTAM_SOURCES)
    .default("auto")
    .describe(
      "Source to try first when both have a key; the other is tried if it fails. auto = skylink first. A source without its key is skipped",
    ),
});

export type GetNotamsInput = z.output<typeof getNotamsInput>;
