// get_aviation_news: recent articles from aviation news feeds, newest first, optionally filtered
// by keywords. Articles are as the publishers give them: nothing is scored, ranked or classified.

import { fetchFeed, NEWS_SOURCES, type NewsSourceId } from "./feeds";
import type { FeedItem } from "./parse";
import type { GetAviationNewsInput } from "./schema";

const MS_PER_HOUR = 3_600_000;

export interface NewsArticle extends FeedItem {
  /** The publisher, e.g. AvWeb. */
  source: string;
}

export interface NewsSourceStatus {
  id: NewsSourceId;
  name: string;
  status: "ok" | "failed";
  /** Items in the feed (before the age and keyword filters). */
  itemCount: number;
  error: string | null;
}

export interface AviationNewsResult {
  articles: NewsArticle[];
  totalMatches: number;
  sources: NewsSourceStatus[];
  notes: string[];
}

interface SourceRead {
  status: NewsSourceStatus;
  articles: NewsArticle[];
}

async function readSource(source: (typeof NEWS_SOURCES)[number]): Promise<SourceRead> {
  try {
    const items = await fetchFeed(source.url);
    const status = {
      id: source.id,
      name: source.name,
      status: "ok" as const,
      itemCount: items.length,
      error: null,
    };
    return { status, articles: items.map((item) => ({ ...item, source: source.name })) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      status: { id: source.id, name: source.name, status: "failed", itemCount: 0, error: reason },
      articles: [],
    };
  }
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A test for any keyword as a whole word, case ignored; null when there are none. */
function keywordTest(keywords: string[] | undefined): RegExp | null {
  if (!keywords) return null;
  return new RegExp(`(^|\\W)(${keywords.map(escapeRegex).join("|")})(\\W|$)`, "i");
}

function isWanted(article: NewsArticle, cutoffMs: number, keywords: RegExp | null): boolean {
  if (article.publishedUtc === null || Date.parse(article.publishedUtc) < cutoffMs) return false;
  return keywords === null || keywords.test(`${article.title} ${article.summary}`);
}

/** Newest first; the same link from two feeds once. */
function newestUnique(articles: NewsArticle[]): NewsArticle[] {
  const sorted = [...articles].sort((first, second) =>
    (second.publishedUtc ?? "").localeCompare(first.publishedUtc ?? ""),
  );
  const byUrl = new Map<string, NewsArticle>();
  for (const article of sorted) if (!byUrl.has(article.url)) byUrl.set(article.url, article);
  return [...byUrl.values()];
}

/** Recent articles from the chosen feeds. Fails only when no feed answers. */
export async function getAviationNews(
  input: GetAviationNewsInput,
  now = new Date(),
): Promise<AviationNewsResult> {
  const chosen = NEWS_SOURCES.filter(
    (source) => !input.sources || input.sources.includes(source.id),
  );
  const reads = await Promise.all(chosen.map(readSource));
  const sources = reads.map((read) => read.status);
  const failed = sources.filter((source) => source.status === "failed");
  if (failed.length === sources.length)
    throw new Error(
      `No news feed answered: ${failed.map((source) => `${source.name} (${source.error ?? ""})`).join("; ")}`,
    );
  const cutoffMs = now.getTime() - input.maxAgeHours * MS_PER_HOUR;
  const keywords = keywordTest(input.keywords);
  const matches = newestUnique(
    reads
      .flatMap((read) => read.articles)
      .filter((article) => isWanted(article, cutoffMs, keywords)),
  );
  const notes: string[] = [];
  if (failed.length > 0)
    notes.push(`Not read: ${failed.map((source) => source.name).join(", ")} (see sources).`);
  if (matches.length === 0)
    notes.push(
      `No article in the last ${String(input.maxAgeHours)} h matches; widen maxAgeHours or the keywords.`,
    );
  return {
    articles: matches.slice(0, input.maxResults),
    totalMatches: matches.length,
    sources,
    notes,
  };
}
