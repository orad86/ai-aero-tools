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

  it("passes the endpoint's message through, and only asks to retry a 5xx", async () => {
    stubFetch(
      {
        error: "unknown_collection",
        message: 'Unknown collection "GAD". Pick one of: orad_notes, b747_400.',
      },
      400,
    );
    const refused = await searchKnowledgeBaseTool.execute({
      collection: "GAD",
      query: "preflight",
    });
    expect(refused.success).toBe(false);
    if (!refused.success) {
      expect(refused.error).toContain("HTTP 400");
      expect(refused.error).toContain("Pick one of: orad_notes, b747_400.");
      expect(refused.error).not.toContain("Try again");
    }
    stubFetch({ error: "internal", message: "retrieval failed" }, 500);
    const failed = await searchKnowledgeBaseTool.execute({ collection: "b747_400", query: "x" });
    if (!failed.success)
      expect(failed.error).toMatch(/HTTP 500: retrieval failed\. Try again shortly/);
  });

  it("names the deployment's collections in its description when AERO_KNOWLEDGE_BASE_COLLECTIONS is set", async () => {
    expect(searchKnowledgeBaseTool.definition.function.description).toContain(
      "An unknown collection's error lists the valid ones.",
    );
    vi.resetModules();
    process.env.AERO_KNOWLEDGE_BASE_COLLECTIONS =
      "orad_notes: search this first; b747_400: Boeing 747-400";
    try {
      const fresh = await import("../../../src/tools/reference/search-knowledge-base");
      expect(fresh.searchKnowledgeBaseTool.definition.function.description).toContain(
        "Collections (id: what it covers): orad_notes: search this first; b747_400: Boeing 747-400.",
      );
    } finally {
      delete process.env.AERO_KNOWLEDGE_BASE_COLLECTIONS;
    }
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
