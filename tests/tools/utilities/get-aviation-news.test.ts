// get_aviation_news: RSS and Atom parsing (CDATA, entities, unclosed tags, date-only feeds), the
// age and keyword filters, order, failed feeds and the 10-minute cache.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { safeFetchBufferMock } = vi.hoisted(() => ({ safeFetchBufferMock: vi.fn() }));
vi.mock("../../../src/utils/safe-fetch", () => ({ safeFetchBuffer: safeFetchBufferMock }));

import { clearNewsCache, getAviationNewsTool } from "../../../src/tools/utilities";
import { parseFeed } from "../../../src/tools/utilities/get-aviation-news/parse";

const NOW = new Date("2026-12-07T21:00:00Z");

const rss = (items: string) =>
  `<?xml version="1.0"?><rss><channel><title>Feed</title>${items}</channel></rss>`;
const item = (
  title: string,
  pubDate: string,
  link = `https://example.com/${encodeURIComponent(title)}`,
) =>
  `<item><title><![CDATA[${title}]]></title><link>${link}</link><description>&lt;p&gt;About ${title} &amp;amp; more&lt;/p&gt;</description><pubDate>${pubDate}</pubDate></item>`;

const FEEDS: Record<string, string> = {
  "https://www.avweb.com/rss/": rss(
    item("FAA issues new rule", "Mon, 07 Dec 2026 20:00:00 +0000") +
      item("Old story", "Mon, 30 Nov 2026 10:00:00 +0000"),
  ),
  "https://www.faa.gov/newsroom/press_releases/rss": rss(
    "<item><title>FAA press release</title><link>https://www.faa.gov/newsroom/x</link><description>Text</description><pubDate>December 7, 2026\n</item>",
  ),
  "https://simpleflying.com/feed/": rss(
    item("Airline adds routes", "Mon, 07 Dec 2026 20:30:00 GMT") +
      item(
        "FAA issues new rule",
        "Mon, 07 Dec 2026 19:00:00 GMT",
        "https://example.com/FAA%20issues%20new%20rule",
      ),
  ),
};

function serveFeeds(failing: string[] = []) {
  safeFetchBufferMock.mockImplementation(async (url: string) => {
    if (failing.some((host) => url.includes(host)) || !(url in FEEDS))
      throw new Error(`HTTP 503 fetching ${url}`);
    return {
      buffer: Buffer.from(FEEDS[url] ?? ""),
      contentType: "application/rss+xml",
      lastModified: null,
    };
  });
}

async function news(input: Record<string, unknown>) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const result = await getAviationNewsTool.execute(input);
  vi.useRealTimers();
  return result;
}

beforeEach(() => {
  clearNewsCache();
  safeFetchBufferMock.mockReset();
});

describe("get_aviation_news", () => {
  it("returns recent articles newest first, each link once, with each feed's status", async () => {
    serveFeeds();
    const result = await news({ sources: ["avweb", "faa", "simple_flying"] });
    if (!result.success) throw new Error(result.error);
    expect(result.data.articles.map((article) => [article.source, article.title])).toEqual([
      ["Simple Flying", "Airline adds routes"],
      ["AvWeb", "FAA issues new rule"],
      ["FAA press releases", "FAA press release"],
    ]);
    expect(result.data.articles[1]?.summary).toBe("About FAA issues new rule & more");
    expect(result.data.articles[2]).toMatchObject({
      publishedUtc: "2026-12-07T00:00:00.000Z",
      hasPublishedTime: false,
    });
    expect(
      result.data.sources.map((source) => [source.id, source.status, source.itemCount]),
    ).toEqual([
      ["avweb", "ok", 2],
      ["faa", "ok", 1],
      ["simple_flying", "ok", 2],
    ]);
  });

  it("filters by whole keywords and by age", async () => {
    serveFeeds();
    const result = await news({
      sources: ["avweb", "simple_flying"],
      keywords: ["faa"],
      maxAgeHours: 500,
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.articles.map((article) => article.title)).toEqual(["FAA issues new rule"]);
    const partWord = await news({ sources: ["simple_flying"], keywords: ["route"] });
    if (partWord.success) expect(partWord.data.articles).toEqual([]);
    const older = await news({ sources: ["avweb"], maxAgeHours: 200 });
    if (older.success) expect(older.data.totalMatches).toBe(2);
  });

  it("reports a failed feed and keeps the others; fails only when none answers", async () => {
    serveFeeds(["avweb.com"]);
    const partial = await news({ sources: ["avweb", "simple_flying"] });
    if (!partial.success) throw new Error(partial.error);
    expect(partial.data.sources[0]).toMatchObject({
      id: "avweb",
      status: "failed",
      error: expect.stringContaining("HTTP 503"),
    });
    expect(partial.data.notes[0]).toContain("Not read: AvWeb");
    const none = await news({ sources: ["avweb"] });
    expect(none.success).toBe(false);
    if (!none.success) expect(none.error).toContain("No news feed answered");
  });

  it("keeps each feed for 10 minutes and asks only the chosen sources", async () => {
    serveFeeds();
    await news({ sources: ["simple_flying"] });
    await news({ sources: ["simple_flying"] });
    expect(safeFetchBufferMock).toHaveBeenCalledTimes(1);
    expect(safeFetchBufferMock.mock.calls[0]?.[1]).toMatchObject({
      allowedDomains: ["simpleflying.com"],
    });
  });

  it("rejects an unknown source and a zero maxResults", async () => {
    const result = await getAviationNewsTool.execute({ sources: ["cnn"], maxResults: 0 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain("sources");
      expect(result.error).toContain("maxResults");
    }
  });
});

describe("feed parsing", () => {
  it("reads Atom entries and numeric entities, and drops items without a title or link", () => {
    const atom = `<feed><entry><title>Caf&#233; &#x2014; news</title><link rel="alternate" href="https://example.com/a"/><summary>S</summary><updated>2026-12-07T10:00:00Z</updated></entry>
      <entry><title>No link</title></entry></feed>`;
    expect(parseFeed(atom)).toEqual([
      {
        title: "Café — news",
        summary: "S",
        url: "https://example.com/a",
        publishedUtc: "2026-12-07T10:00:00.000Z",
        hasPublishedTime: true,
      },
    ]);
  });

  it("strips markup from titles and summaries and never keeps a javascript: link", () => {
    const hostile = rss(
      `<item><title>&lt;script&gt;alert(1)&lt;/script&gt;Hi</title><link>javascript:alert(1)</link></item>`,
    );
    expect(parseFeed(hostile)).toEqual([]);
    const tagged = parseFeed(
      rss(`<item><title><![CDATA[<b>Bold</b> news]]></title><link>https://e.com/b</link></item>`),
    );
    expect(tagged[0]?.title).toBe("Bold news");
    expect(tagged[0]?.publishedUtc).toBeNull();
  });

  it("keeps a numeric reference that names no character, and caps a long title", () => {
    const items = parseFeed(
      rss(
        `<item><title>Big &#99999999; ${"x".repeat(400)}</title><link>https://e.com/c</link></item>`,
      ),
    );
    expect(items[0]?.title.startsWith("Big &#99999999; x")).toBe(true);
    expect(items[0]?.title).toHaveLength(300);
  });

  it("reads a single-quoted Atom href, and falls back to the guid when the link is not a web URL", () => {
    const atom = parseFeed(
      `<feed><entry><title>A</title><link href='https://e.com/atom'/></entry></feed>`,
    );
    expect(atom[0]?.url).toBe("https://e.com/atom");
    const guid = parseFeed(
      rss(`<item><title>G</title><link>javascript:x</link><guid>https://e.com/guid</guid></item>`),
    );
    expect(guid[0]?.url).toBe("https://e.com/guid");
  });
});
