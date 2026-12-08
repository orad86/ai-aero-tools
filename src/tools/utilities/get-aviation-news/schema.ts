import { z } from "zod";

import { NEWS_SOURCE_IDS } from "./feeds";

export const getAviationNewsInput = z.object({
  keywords: z
    .array(z.string().trim().min(2).max(50))
    .min(1)
    .max(10)
    .optional()
    .describe(
      "Keep articles whose title or summary contains any of these words, e.g. ['FAA', 'drone']",
    ),
  sources: z
    .array(z.enum(NEWS_SOURCE_IDS))
    .min(1)
    .max(NEWS_SOURCE_IDS.length)
    .optional()
    .describe(`Feeds to read (default: all): ${NEWS_SOURCE_IDS.join(", ")}`),
  maxAgeHours: z
    .number()
    .min(1)
    .max(720)
    .default(48)
    .describe("Only articles published in the last N hours, 1-720"),
  maxResults: z.number().int().min(1).max(50).default(10).describe("Articles to return, 1-50"),
});

export type GetAviationNewsInput = z.output<typeof getAviationNewsInput>;
