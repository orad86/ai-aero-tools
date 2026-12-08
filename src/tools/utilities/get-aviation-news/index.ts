// get_aviation_news: recent articles from aviation news feeds.

import { defineTool } from "../../define-tool";
import { NEWS_HOSTS } from "./feeds";
import { getAviationNews } from "./logic";
import { getAviationNewsInput } from "./schema";

export const getAviationNewsTool = defineTool({
  name: "get_aviation_news",
  description:
    "Recent aviation news from publishers' RSS feeds (AvWeb, AOPA, FAA press releases, Flying, " +
    "Simple Flying, AeroTime, The Aviationist, Flightradar24 blog), newest first. Inputs: optional " +
    "keywords (any, whole words), sources, maxAgeHours, maxResults. Returns articles (title, summary, " +
    "url, source, publishedUtc) as the feeds give them, the status of each feed and notes; no key needed.",
  input: getAviationNewsInput,
  example: { keywords: ["FAA"], maxAgeHours: 72, maxResults: 5 },
  network: NEWS_HOSTS,
  run: (input) => getAviationNews(input),
});

export { getAviationNewsInput, type GetAviationNewsInput } from "./schema";
export { clearNewsCache, NEWS_SOURCES, type NewsSourceId } from "./feeds";
export type { AviationNewsResult, NewsArticle, NewsSourceStatus } from "./logic";
