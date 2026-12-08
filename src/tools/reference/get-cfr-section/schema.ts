import { z } from "zod";

/** A 14 CFR section number: part, a dot, the section (e.g. 91.151, 61.57, 1.1). */
const SECTION_PATTERN = /^\d{1,4}\.\d{1,5}[a-z]?$/i;

export const getCfrSectionInput = z
  .object({
    section: z
      .string()
      .trim()
      .regex(SECTION_PATTERN, "a section number such as 91.151 or 61.57 (no § sign)")
      .optional()
      .describe("Section number, e.g. 91.151 or 61.57"),
    part: z
      .number()
      .int()
      .min(1)
      .max(1399)
      .optional()
      .describe("The part an appendix belongs to, e.g. 91 (needed with appendix)"),
    appendix: z
      .string()
      .trim()
      .min(1)
      .max(150)
      .optional()
      .describe("Appendix as search_cfr_regulations names it, e.g. 'Appendix D to Part 91'"),
    maxChars: z
      .number()
      .int()
      .min(1000)
      .max(100_000)
      .default(20_000)
      .describe("Longest text to return, characters; longer text is cut and flagged"),
  })
  .refine((input) => (input.section === undefined) !== (input.appendix === undefined), {
    error: "give section (e.g. 91.151), or part with appendix",
  })
  .refine((input) => input.appendix === undefined || input.part !== undefined, {
    path: ["part"],
    error: "appendix needs its part, e.g. part 91",
  });

export type GetCfrSectionInput = z.output<typeof getCfrSectionInput>;
