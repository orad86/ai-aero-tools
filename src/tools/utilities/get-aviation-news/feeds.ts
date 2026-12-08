// The news feeds get_aviation_news reads. Each is the publisher's own RSS feed, fetched with an
// honest User-Agent, a timeout and a size cap, and kept for 10 minutes. Checked live 2026-12-07;
// Aviation Week's feed (last item March 2025) and the Currents API (general news, key needed) were
// dropped.

import { LRUCache } from "../../../utils/lru-cache";
import { safeFetchBuffer } from "../../../utils/safe-fetch";
import { USER_AGENT } from "../../../utils/user-agent";
import { parseFeed, type FeedItem } from "./parse";

export const NEWS_SOURCES = [
  { id: "avweb", name: "AvWeb", url: "https://www.avweb.com/rss/" },
  { id: "aopa", name: "AOPA", url: "https://www.aopa.org/rss" },
  { id: "faa", name: "FAA press releases", url: "https://www.faa.gov/newsroom/press_releases/rss" },
  { id: "flying", name: "Flying", url: "https://www.flyingmag.com/feed/" },
  { id: "simple_flying", name: "Simple Flying", url: "https://simpleflying.com/feed/" },
  { id: "aerotime", name: "AeroTime", url: "https://www.aerotime.aero/feed" },
  { id: "the_aviationist", name: "The Aviationist", url: "https://theaviationist.com/feed/" },
  {
    id: "flightradar24",
    name: "Flightradar24 blog",
    url: "https://www.flightradar24.com/blog/feed/",
  },
] as const;

export type NewsSourceId = (typeof NEWS_SOURCES)[number]["id"];
export const NEWS_SOURCE_IDS = NEWS_SOURCES.map((source) => source.id) as [
  NewsSourceId,
  ...NewsSourceId[],
];
/** The feed's domain without "www."; the allowlist covers its subdomains (avweb.com redirects to it). */
const domainOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");
export const NEWS_HOSTS = NEWS_SOURCES.map((source) => domainOf(source.url));

const TIMEOUT_MS = 20_000;
const MAX_FEED_BYTES = 3 * 1024 * 1024;
const CACHE_TTL_MS = 10 * 60_000;
const feedCache = new LRUCache<string, FeedItem[]>(NEWS_SOURCES.length, CACHE_TTL_MS);

/** Empties the 10-minute feed cache (tests). */
export function clearNewsCache(): void {
  feedCache.clear();
}

/** The feed's items, from the cache when fetched in the last 10 minutes. */
export async function fetchFeed(url: string): Promise<FeedItem[]> {
  const cached = feedCache.get(url);
  if (cached) return cached;
  const { buffer } = await safeFetchBuffer(url, {
    timeoutMs: TIMEOUT_MS,
    maxResponseBytes: MAX_FEED_BYTES,
    allowedDomains: [domainOf(url)],
    fetchOptions: {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/rss+xml, application/xml, text/xml",
      },
    },
  });
  const items = parseFeed(buffer.toString("utf8"));
  feedCache.set(url, items);
  return items;
}
