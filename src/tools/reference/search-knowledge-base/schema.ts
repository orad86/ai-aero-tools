import { z } from "zod";

export const searchKnowledgeBaseInput = z.object({
  collection: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe(
      "Which part of the deployment's material to search, in its own vocabulary (e.g. a course id).",
    ),
  query: z.string().trim().min(1).max(500).describe("Free-text search query."),
  maxResultsCount: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("How many passages to return. The deployment picks a default when omitted."),
});

export type SearchKnowledgeBaseInput = z.output<typeof searchKnowledgeBaseInput>;

export const knowledgePassage = z.object({
  passageText: z.string(),
  citationText: z.string(),
  authorityLabel: z.string().optional(),
  isGeneralReference: z.boolean(),
  relevanceScore: z.number(),
});

export type KnowledgePassage = z.output<typeof knowledgePassage>;
