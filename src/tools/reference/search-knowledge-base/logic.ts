// search_knowledge_base: a deployment's own material, reached over HTTP. The URL and credentials
// are the deployment's, not the caller's — see docs/knowledge-base-tools.md.

import { z } from "zod";
import { knowledgePassage, type SearchKnowledgeBaseInput } from "./schema";

const TIMEOUT_MS = 20_000;

const response = z.object({ passages: z.array(knowledgePassage) });

export interface SearchKnowledgeBaseResult {
  passages: z.output<typeof knowledgePassage>[];
}

function requireConfig(): { url: string; apiKey: string } {
  const url = process.env.AERO_KNOWLEDGE_BASE_URL;
  const apiKey = process.env.AERO_KNOWLEDGE_BASE_API_KEY;
  if (!url || !apiKey) {
    throw new Error(
      "search_knowledge_base needs AERO_KNOWLEDGE_BASE_URL and AERO_KNOWLEDGE_BASE_API_KEY " +
        "(docs/knowledge-base-tools.md): this deployment has not configured a knowledge base.",
    );
  }
  return { url, apiKey };
}

async function postJson(
  url: string,
  apiKey: string,
  body: SearchKnowledgeBaseInput,
): Promise<Response> {
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new Error(
        `The knowledge base did not answer within ${String(TIMEOUT_MS / 1000)} s. Try again shortly.`,
      );
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`The knowledge base could not be reached (${reason}). Try again shortly.`);
  }
}

/** The deployment's own material matching `input.query`, from the endpoint it configured. */
export async function searchKnowledgeBase(
  input: SearchKnowledgeBaseInput,
): Promise<SearchKnowledgeBaseResult> {
  const { url, apiKey } = requireConfig();
  const res = await postJson(url, apiKey, input);
  if (!res.ok)
    throw new Error(`The knowledge base answered HTTP ${String(res.status)}. Try again shortly.`);
  const body: unknown = await res.json().catch(() => null);
  const parsed = response.safeParse(body);
  if (!parsed.success) throw new Error("The knowledge base answered in an unexpected format.");
  return { passages: parsed.data.passages };
}
