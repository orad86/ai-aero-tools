// Notamify API client (https://api.notamify.com/api/v2/notams, NOTAMIFY_API_KEY). Returns the
// NOTAMs for a location from now to a given time (tomorrow by default), all series, each with `geo`
// parsed from its Q-line and text. A page holds at most 30 NOTAMs and costs one credit, so pages
// are read up to MAX_PAGES and a longer answer is flagged. An empty list means Notamify has none;
// errors throw. Complete answers are cached in the optional DynamoDB cache (src/utils/cache.ts)
// for 12 hours.

import { z } from "zod";

import { TIMEOUTS } from "../config/constants";
import { getCached, setCache } from "./cache";
import { parseNotamGeo, type NotamGeo } from "./notam/notam-parser";

export const NOTAMIFY_HOST = "api.notamify.com";

const notamifyNotam = z.object({
  notam_number: z.string(),
  icao_code: z.string().nullish(),
  location: z.string().nullish(),
  classification: z.string().nullish(),
  qcode: z.string().nullish(),
  is_permanent: z.boolean().nullish(),
  is_estimated: z.boolean().nullish(),
  starts_at: z.string().nullish(),
  ends_at: z.string().nullish(),
  message: z.string().nullish(),
  icao_message: z.string().nullish(),
  interpretation: z
    .looseObject({ description: z.string().nullish(), excerpt: z.string().nullish() })
    .nullish(),
});
const notamifyResponse = z.object({
  notams: z.array(notamifyNotam).nullish(),
  total_count: z.number().nullish(),
});

export type NotamifyNotam = z.infer<typeof notamifyNotam> & { geo: NotamGeo | null };

export interface NotamifyAnswer {
  notams: NotamifyNotam[];
  /** Why the list may lack NOTAMs (more pages than are read); null when it is complete. */
  feedProblem: string | null;
}

const DAY_MS = 86_400_000;
/** The API's largest page. */
const PAGE_SIZE = 30;
/** Most pages read for one answer: 300 NOTAMs, 10 credits. */
const MAX_PAGES = 10;

type NotamifyPage = z.infer<typeof notamifyResponse>;

interface Query {
  icao: string;
  /** End of the period asked for, ms since the epoch. */
  untilMs: number;
}

async function fetchPage(query: Query, page: number, apiKey: string): Promise<NotamifyPage> {
  const searchParams = new URLSearchParams({
    location: query.icao,
    starts_at: new Date().toISOString().replace("Z", ""),
    ends_at: new Date(query.untilMs).toISOString().replace("Z", ""),
    page: String(page),
    per_page: String(PAGE_SIZE),
    classification: "all",
    series: "all",
  });
  const response = await fetch(
    `https://${NOTAMIFY_HOST}/api/v2/notams?${searchParams.toString()}`,
    {
      headers: { Authorization: `Token ${apiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(TIMEOUTS.API_REQUEST),
    },
  );
  if (response.status === 404) return { notams: [] };
  if (response.status === 401) throw new Error("Notamify rejected the API key (HTTP 401)");
  if (!response.ok) throw new Error(`Notamify answered HTTP ${String(response.status)}`);
  return notamifyResponse.parse(await response.json());
}

const withGeo = (notam: z.infer<typeof notamifyNotam>): NotamifyNotam => ({
  ...notam,
  geo: notam.icao_message ? parseNotamGeo(notam.icao_message, notam.message ?? undefined) : null,
});

async function fetchFromNotamify(query: Query, apiKey: string): Promise<NotamifyAnswer> {
  const notams: NotamifyNotam[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const body = await fetchPage(query, page, apiKey);
    const rows = body.notams ?? [];
    notams.push(...rows.map(withGeo));
    const isLastPage =
      typeof body.total_count === "number"
        ? page * PAGE_SIZE >= body.total_count
        : rows.length < PAGE_SIZE;
    if (isLastPage || rows.length === 0) return { notams, feedProblem: null };
  }
  return {
    notams,
    feedProblem: `Notamify has more NOTAMs for ${query.icao} than the ${String(notams.length)} read`,
  };
}

function failureReason(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.name === "TimeoutError" ? "timed out" : error.message;
}

/** The end of the UTC day `untilMs` falls in, tomorrow at the earliest: calls on one day share a cache entry. */
function endOfPeriod(untilMs: number | undefined): number {
  const until = Math.max(untilMs ?? 0, Date.now() + DAY_MS);
  return Math.ceil(until / DAY_MS) * DAY_MS;
}

/** NOTAMs for an airport or FIR from now to the end of the day of `untilMs` (default tomorrow); `isCacheSkipped` asks Notamify even when a cached answer exists. Throws without NOTAMIFY_API_KEY or on failure. */
export async function fetchNotamifyNotams(
  icaoCode: string,
  untilMs?: number,
  { isCacheSkipped = false }: { isCacheSkipped?: boolean } = {},
): Promise<NotamifyAnswer> {
  const query = { icao: icaoCode.trim().toUpperCase(), untilMs: endOfPeriod(untilMs) };
  const apiKey = process.env.NOTAMIFY_API_KEY;
  if (!apiKey) throw new Error("NOTAMIFY_API_KEY is not set");
  const untilDay = new Date(query.untilMs).toISOString().slice(0, 10);
  const cacheKey = `notam:v3:${query.icao}:${untilDay}`;
  const cached = isCacheSkipped ? null : await getCached<NotamifyNotam[]>(cacheKey);
  if (cached) return { notams: cached, feedProblem: null };
  try {
    const answer = await fetchFromNotamify(query, apiKey);
    if (!answer.feedProblem) {
      void setCache(cacheKey, answer.notams, TIMEOUTS.NOTAM_CACHE, {
        dataType: "notam",
        icaoCode: query.icao,
      });
    }
    return answer;
  } catch (error) {
    throw new Error(`Notamify NOTAMs for ${query.icao} failed: ${failureReason(error)}`);
  }
}

/** Current NOTAMs (today and tomorrow) for an airport or FIR from Notamify. Throws without NOTAMIFY_API_KEY or on failure. */
export async function getNotams(icaoCode: string): Promise<NotamifyNotam[]> {
  return (await fetchNotamifyNotams(icaoCode)).notams;
}
