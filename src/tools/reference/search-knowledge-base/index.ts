// search_knowledge_base: a deployment's own material (a training library, an ops manual), reached
// over HTTP so its data and dependencies never need to live in this package. See
// docs/knowledge-base-tools.md.

import { defineTool } from "../../define-tool";
import { searchKnowledgeBase } from "./logic";
import { searchKnowledgeBaseInput } from "./schema";

/** The deployment's own "id: what it covers; …" text, read once when the tool is defined. */
const collections = process.env.AERO_KNOWLEDGE_BASE_COLLECTIONS?.trim();

export const searchKnowledgeBaseTool = defineTool({
  name: "search_knowledge_base",
  description:
    "Search a deployment's own knowledge base (a training library, an ops manual, a product's " +
    "documentation) over HTTP. Inputs: collection (the deployment's own vocabulary for which part " +
    "to search, e.g. a course id), query, optional maxResultsCount. Returns passages[] with " +
    "passageText, citationText, authorityLabel (who the rule binds, when one in particular), " +
    "isGeneralReference and relevanceScore. Unconfigured without AERO_KNOWLEDGE_BASE_URL and " +
    "AERO_KNOWLEDGE_BASE_API_KEY." +
    (collections
      ? ` Collections (id: what it covers): ${collections}.`
      : " An unknown collection's error lists the valid ones."),
  input: searchKnowledgeBaseInput,
  example: { collection: "b747_400", query: "cabin altitude exceeds 10,000 feet" },
  requiresEnv: ["AERO_KNOWLEDGE_BASE_URL", "AERO_KNOWLEDGE_BASE_API_KEY"],
  optionalEnv: ["AERO_KNOWLEDGE_BASE_COLLECTIONS"],
  network: ["the deployment's AERO_KNOWLEDGE_BASE_URL"],
  run: (input) => searchKnowledgeBase(input),
});

export {
  searchKnowledgeBaseInput,
  knowledgePassage,
  type SearchKnowledgeBaseInput,
  type KnowledgePassage,
} from "./schema";
export type { SearchKnowledgeBaseResult } from "./logic";
