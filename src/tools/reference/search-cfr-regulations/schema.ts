import { z } from "zod";

export const searchCfrRegulationsInput = z.object({
  query: z
    .string()
    .trim()
    .min(2)
    .max(200)
    .describe("Words to search for, e.g. 'VFR fuel requirements' or 'night currency'"),
  part: z
    .number()
    .int()
    .min(1)
    .max(1399)
    .optional()
    .describe(
      "Only this part of 14 CFR, e.g. 91 (general operating rules) or 61 (pilot certification)",
    ),
  maxResults: z.number().int().min(1).max(20).default(10).describe("Sections to return, 1-20"),
});

export type SearchCfrRegulationsInput = z.output<typeof searchCfrRegulationsInput>;
