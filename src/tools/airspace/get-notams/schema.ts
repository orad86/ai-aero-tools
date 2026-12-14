import { z } from "zod";

import { icaoSchema } from "../shared/schema";

export const NOTAM_SOURCES = ["auto", "skylink", "notamify"] as const;
export const NOTAM_CATEGORIES = ["critical", "operational", "informational"] as const;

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
  categories: z
    .array(z.enum(NOTAM_CATEGORIES))
    .min(1)
    .max(3)
    .optional()
    .describe(
      "Keep only these categories (from the ICAO NOTAM code): critical = runway, aerodrome, ILS or navaid out of use; informational = checklists; operational = the rest. Default: all",
    ),
  activeAt: z.iso
    .datetime({ offset: true })
    .optional()
    .describe(
      "Keep only NOTAMs in force at this ISO-8601 time, e.g. 2026-12-14T09:00:00Z. NOTAMs without a known start are kept",
    ),
  maxResults: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe(
      "Most NOTAMs to return, critical first, then operational, then informational, each by start time. Default: all",
    ),
  compact: z
    .boolean()
    .default(false)
    .describe(
      "Omit geo and cut text to its first 200 characters, for busy airports and FIRs. Not for render_notam_map, which needs geo",
    ),
});

export type GetNotamsInput = z.output<typeof getNotamsInput>;
