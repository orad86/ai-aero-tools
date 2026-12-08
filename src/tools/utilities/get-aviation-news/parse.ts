// A small RSS 2.0 / Atom reader for the news feeds: items or entries, CDATA, entities, and feeds
// that leave a tag unclosed (the FAA feed's first pubDate, for one). Text only: every tag in a
// title or summary is removed.

export interface FeedItem {
  title: string;
  summary: string;
  url: string;
  /** ISO 8601 UTC; null when the feed gives no readable date. */
  publishedUtc: string | null;
  /** False when the feed gives a date without a time (published at 00:00 UTC is assumed). */
  hasPublishedTime: boolean;
}

import { decodeEntities } from "../../../utils/html-entities";

const TITLE_MAX_CHARS = 300;
const SUMMARY_MAX_CHARS = 300;

const clip = (value: string, maxChars: number) =>
  value.length > maxChars ? `${value.slice(0, maxChars - 1)}…` : value;
/** Text of a value: CDATA unwrapped, entities decoded (twice, for escaped HTML), tags removed. */
function plainText(raw: string): string {
  const unwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  const once = decodeEntities(unwrapped);
  return decodeEntities(once.replace(/<[^>]*>/g, " "))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The text of the first <tag>, up to its closing tag or, when unclosed, the next tag. */
function tagText(xml: string, tag: string): string | null {
  const closed = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i").exec(xml);
  if (closed) return closed[1] ?? null;
  const open = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)`, "i").exec(xml);
  return open ? (open[1] ?? null) : null;
}

const isWebUrl = (value: string) => /^https?:\/\//i.test(value);

/** Atom <link href="..."> (rel alternate or none), else the RSS <link> text, else the guid. */
function linkOf(xml: string): string {
  const atom =
    /<link\b(?=[^>]*\bhref=["']([^"']+)["'])(?![^>]*\brel=["'](?!alternate)[^"']*["'])[^>]*>/i.exec(
      xml,
    );
  const candidates = [atom?.[1], tagText(xml, "link"), tagText(xml, "guid")];
  return candidates.map((value) => plainText(value ?? "")).find(isWebUrl) ?? "";
}

function dateOf(xml: string): { publishedUtc: string | null; hasPublishedTime: boolean } {
  const raw = ["pubDate", "dc:date", "published", "updated"]
    .map((tag) => tagText(xml, tag))
    .find((value) => value?.trim());
  const text = raw ? plainText(raw) : "";
  const hasPublishedTime = /\d:\d/.test(text);
  const ms = Date.parse(hasPublishedTime ? text : `${text} 00:00:00 UTC`);
  if (!text || Number.isNaN(ms)) return { publishedUtc: null, hasPublishedTime: false };
  return { publishedUtc: new Date(ms).toISOString(), hasPublishedTime };
}

function itemOf(xml: string): FeedItem | null {
  const title = plainText(tagText(xml, "title") ?? "");
  const url = linkOf(xml);
  if (!title || !url) return null;
  const summary = plainText(tagText(xml, "description") ?? tagText(xml, "summary") ?? "");
  return {
    title: clip(title, TITLE_MAX_CHARS),
    summary: clip(summary, SUMMARY_MAX_CHARS),
    url,
    ...dateOf(xml),
  };
}

/** The items of an RSS feed or the entries of an Atom feed. */
export function parseFeed(xml: string): FeedItem[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  return blocks.map(itemOf).filter((item): item is FeedItem => item !== null);
}
