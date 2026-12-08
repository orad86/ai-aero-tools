// search_cfr_regulations: the eCFR request (Title 14, current text), one version per section,
// plain-text headings and excerpts, links, and upstream failures.

import { afterEach, describe, expect, it, vi } from "vitest";

import { searchCfrRegulationsTool } from "../../../src/tools/reference";

const NOW = new Date("2026-12-07T12:00:00Z");

const result = (section: string | null, startsOn: string, extra: Record<string, unknown> = {}) => ({
  hierarchy: { part: "91", section, appendix: null, subpart: "B" },
  headings: {
    part: "General Operating and Flight Rules",
    section: `<strong>Fuel</strong> requirements ${section ?? ""}`,
  },
  full_text_excerpt: "No person may begin a flight under <strong>VFR</strong> &amp; …",
  starts_on: startsOn,
  ends_on: null,
  removed: false,
  ...extra,
});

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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function search(input: Record<string, unknown>) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  return searchCfrRegulationsTool.execute(input);
}

describe("search_cfr_regulations", () => {
  it("asks eCFR for current Title 14 text and returns plain-text results with links", async () => {
    const fetchMock = stubFetch({
      results: [result("91.151", "2016-12-30")],
      meta: { total_count: 1 },
    });
    const response = await search({ query: "VFR fuel", part: 91, maxResults: 5 });
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.hostname).toBe("www.ecfr.gov");
    expect(url.searchParams.get("date")).toBe("current");
    expect(url.searchParams.get("hierarchy[title]")).toBe("14");
    expect(url.searchParams.get("hierarchy[part]")).toBe("91");
    expect(url.searchParams.get("per_page")).toBe("15");
    if (!response.success) throw new Error(response.error);
    expect(response.data.results).toEqual([
      {
        citation: "14 CFR 91.151",
        part: "91",
        section: "91.151",
        appendix: null,
        heading: "Fuel requirements 91.151",
        partHeading: "General Operating and Flight Rules",
        excerpt: "No person may begin a flight under VFR & …",
        effectiveDate: "2016-12-30",
      },
    ]);
  });

  it("keeps one version per section, the newest in effect, and skips future and removed ones", async () => {
    stubFetch({
      results: [
        result("91.205", "2024-11-21"),
        result("91.205", "2025-01-21"),
        result("91.215", "2027-03-01"),
        result("91.117", "2016-12-30", { removed: true }),
        result("91.151", "2016-12-30"),
      ],
    });
    const response = await search({ query: "VFR" });
    if (!response.success) throw new Error(response.error);
    expect(response.data.results.map((item) => [item.section, item.effectiveDate])).toEqual([
      ["91.205", "2025-01-21"],
      ["91.151", "2016-12-30"],
    ]);
    expect(response.data.notes.join(" ")).toContain("1 amended version(s) not yet in effect");
  });

  it("cites and links appendices by part", async () => {
    stubFetch({
      results: [
        result(null, "2023-12-18", {
          hierarchy: {
            part: "43",
            section: null,
            appendix: "Appendix F to Part 43",
            subpart: null,
          },
          headings: { appendix: "ATC Transponder Tests and Inspections" },
        }),
      ],
    });
    const response = await search({ query: "transponder" });
    if (!response.success) throw new Error(response.error);
    const [appendix] = response.data.results;
    expect(appendix?.citation).toBe("14 CFR Part 43, Appendix F");
    expect(appendix?.heading).toBe("ATC Transponder Tests and Inspections");
    expect(appendix?.appendix).toBe("Appendix F to Part 43");
    expect(appendix).not.toHaveProperty("url");
  });

  it("says so when nothing matches", async () => {
    stubFetch({ results: [], meta: { total_count: 0 } });
    const response = await search({ query: "zzqqxx" });
    if (!response.success) throw new Error(response.error);
    expect(response.data.results).toEqual([]);
    expect(response.data.notes.join(" ")).toContain("No current 14 CFR section matches");
  });

  it("fails with the reason when eCFR errors or answers in another format", async () => {
    stubFetch({ error: "busy" }, 503);
    const failed = await search({ query: "VFR" });
    expect(failed.success).toBe(false);
    if (!failed.success) expect(failed.error).toContain("HTTP 503");
    stubFetch({ unexpected: true });
    const odd = await search({ query: "VFR" });
    expect(odd.success).toBe(false);
    if (!odd.success) expect(odd.error).toContain("unexpected format");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>blocked</html>")));
    const html = await search({ query: "VFR" });
    expect(html.success).toBe(false);
    if (!html.success) expect(html.error).toContain("unexpected format");
  });

  it("rejects a one-letter query and an out-of-range part", async () => {
    const response = await searchCfrRegulationsTool.execute({ query: "V", part: 5000 });
    expect(response.success).toBe(false);
    if (!response.success) {
      expect(response.error).toContain("query");
      expect(response.error).toContain("part");
    }
  });
});
