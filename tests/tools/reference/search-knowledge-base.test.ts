// search_knowledge_base: the HTTP request to AERO_KNOWLEDGE_BASE_URL, auth, the response shape,
// missing configuration, and upstream failures.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { searchKnowledgeBaseTool } from "../../../src/tools/reference";

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const passage = {
  passageText: "Don the oxygen masks.",
  citationText: "Boeing 747-400 QRH, 2.1",
  isGeneralReference: false,
  relevanceScore: 0.9,
};

beforeEach(() => {
  process.env.AERO_KNOWLEDGE_BASE_URL = "https://skytutor-lite.example/api/search-knowledge-base";
  process.env.AERO_KNOWLEDGE_BASE_API_KEY = "test-key";
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.AERO_KNOWLEDGE_BASE_URL;
  delete process.env.AERO_KNOWLEDGE_BASE_API_KEY;
});

describe("search_knowledge_base", () => {
  it("POSTs the input to the configured URL with a bearer token, and returns the passages", async () => {
    const fetchMock = stubFetch({ passages: [passage] });
    const response = await searchKnowledgeBaseTool.execute({
      collection: "b747_400",
      query: "cabin altitude",
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://skytutor-lite.example/api/search-knowledge-base");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    expect(JSON.parse(String(init.body))).toEqual({
      collection: "b747_400",
      query: "cabin altitude",
    });
    if (!response.success) throw new Error(response.error);
    expect(response.data.passages).toEqual([passage]);
  });

  it("is unconfigured without both environment variables", async () => {
    delete process.env.AERO_KNOWLEDGE_BASE_URL;
    const response = await searchKnowledgeBaseTool.execute({ collection: "b747_400", query: "x" });
    expect(response.success).toBe(false);
    if (!response.success) {
      expect(response.error).toContain("AERO_KNOWLEDGE_BASE_URL");
      expect(response.error).toContain("AERO_KNOWLEDGE_BASE_API_KEY");
    }
  });

  it("fails with the reason when the endpoint errors or answers in an unexpected format", async () => {
    stubFetch({ error: "busy" }, 503);
    const failed = await searchKnowledgeBaseTool.execute({ collection: "b747_400", query: "x" });
    expect(failed.success).toBe(false);
    if (!failed.success) expect(failed.error).toContain("HTTP 503");

    stubFetch({ unexpected: true });
    const odd = await searchKnowledgeBaseTool.execute({ collection: "b747_400", query: "x" });
    expect(odd.success).toBe(false);
    if (!odd.success) expect(odd.error).toContain("unexpected format");
  });

  it("rejects an empty collection, an empty query, and an out-of-range maxResultsCount", async () => {
    const response = await searchKnowledgeBaseTool.execute({
      collection: "",
      query: "",
      maxResultsCount: 0,
    });
    expect(response.success).toBe(false);
    if (!response.success) {
      expect(response.error).toContain("collection");
      expect(response.error).toContain("query");
      expect(response.error).toContain("maxResultsCount");
    }
  });
});
