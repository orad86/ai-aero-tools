// SkyLink NOTAM API client (https://skylinkapi.com/docs/v31/notams/, SKYLINK_NOTAM_API_KEY).
// GET https://data.skylinkapi.com/v3.1/notams/{icao}?include_future=true with the key in the
// x-api-key header. Without include_future the API leaves out NOTAMs that have not started. The
// feed is FAA SWIM (international NOTAMs that reach the FAA system), so it is strongest in the US.
// An airport query also returns the NOTAMs of its FIR; a FIR query returns the FIR's own. Expired
// NOTAMs are never returned. An empty list (source_status no_notams) is also what a code it doesn't
// know gets (seen 2026-12-29: LLHZ, KRHV and ZZZZ alike, though the FIRs of the first two had NOTAMs),
// so it is reported as a problem, like a stale or unavailable feed. Answers are kept 5 minutes in
// memory (the provider recommends 2-5 minute caching) so repeated calls do not spend the quota.
// The free plan allows 2 requests per second: requests start at least 550 ms apart in this process.
// One that fails in passing (connection error, timeout, HTTP 429, 502, 503 or 504) is made once more.

import { z } from "zod";

import { LRUCache } from "../lru-cache";
import { HttpStatusError, withRetry } from "../retry";
import { USER_AGENT } from "../user-agent";

export const SKYLINK_HOST = "data.skylinkapi.com";
export const SKYLINK_KEY_ENV = "SKYLINK_NOTAM_API_KEY";

const TIMEOUT_MS = 15_000;
const CACHE_TTL_MS = 5 * 60 * 1000;
/** Least time between two request starts: the free plan's 2 per second, with a margin. */
export const SKYLINK_MIN_GAP_MS = 550;

const skylinkNotam = z.object({
  raw: z.string(),
  notam_id: z.string().nullish(),
  location: z.string().nullish(),
  /** YYYYMMDDHHMM UTC. */
  effective: z.string().nullish(),
  /** YYYYMMDDHHMM UTC, the same followed by EST, or PERM. */
  expiration: z.string().nullish(),
  body: z.string().nullish(),
  q_code: z.string().nullish(),
});
const skylinkResponse = z.object({
  notams: z.array(skylinkNotam).nullish(),
  /** ok, no_notams, stale or unavailable. */
  source_status: z.string().nullish(),
  /** When the feed last received a message, ISO-8601. */
  feed_last_message: z.string().nullish(),
});

export type SkylinkNotam = z.infer<typeof skylinkNotam>;

export interface SkylinkAnswer {
  notams: SkylinkNotam[];
  /** Why the list may lack NOTAMs (stale or unavailable feed, empty answer); null when nothing suggests it. */
  feedProblem: string | null;
}

const cache = new LRUCache<string, SkylinkAnswer>(500, CACHE_TTL_MS);

/** When the next request may start, ms since the epoch. */
let nextStartMs = 0;

/** Clears the in-memory answer cache and the request pacing (tests). */
export function clearSkylinkCache(): void {
  cache.clear();
  nextStartMs = 0;
}

/** Waits for the next free slot, then runs `request`. */
async function paced<T>(request: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const start = Math.max(now, nextStartMs);
  nextStartMs = start + SKYLINK_MIN_GAP_MS;
  if (start > now) await new Promise((resolve) => setTimeout(resolve, start - now));
  return request();
}

function failure(response: Response): HttpStatusError {
  const messages: Record<number, string> = {
    401: "SkyLink rejected the API key (HTTP 401)",
    403: "the SkyLink plan does not include NOTAMs (HTTP 403)",
    429: "SkyLink rate limit or quota reached (HTTP 429)",
  };
  const { status } = response;
  return new HttpStatusError(
    messages[status] ?? `SkyLink answered HTTP ${String(status)}`,
    response,
  );
}

async function get(icao: string, apiKey: string): Promise<unknown> {
  const url = `https://${SKYLINK_HOST}/v3.1/notams/${encodeURIComponent(icao)}?include_future=true`;
  const response = await fetch(url, {
    headers: { "x-api-key": apiKey, "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw failure(response);
  return response.json();
}

/** The body, asked for twice at most, or an error that names SkyLink. */
async function getTwice(icao: string, apiKey: string): Promise<unknown> {
  try {
    return await withRetry(() => paced(() => get(icao, apiKey)));
  } catch (error) {
    if (error instanceof HttpStatusError) throw error;
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new Error(timedOut ? "SkyLink timed out" : `SkyLink unreachable: ${String(error)}`);
  }
}

function feedProblemOf(icao: string, body: z.infer<typeof skylinkResponse>): string | null {
  const status = body.source_status;
  if (status === "stale" || status === "unavailable") {
    const last = body.feed_last_message ? ` (last message ${body.feed_last_message})` : "";
    return `SkyLink reports its NOTAM feed as ${status}${last}`;
  }
  if (body.notams?.length) return null;
  return `SkyLink returned nothing for ${icao}, not even NOTAMs of a FIR around it, as for a code it doesn't know (ask for the FIR too)`;
}

/** NOTAMs in force or upcoming for an airport or FIR. Throws without the key or on failure. */
export async function fetchSkylinkNotams(icao: string): Promise<SkylinkAnswer> {
  const apiKey = process.env[SKYLINK_KEY_ENV];
  if (!apiKey) throw new Error(`${SKYLINK_KEY_ENV} is not set`);
  const cached = cache.get(icao);
  if (cached) return cached;
  const body = skylinkResponse.parse(await getTwice(icao, apiKey));
  const answer = { notams: body.notams ?? [], feedProblem: feedProblemOf(icao, body) };
  if (!answer.feedProblem) cache.set(icao, answer);
  return answer;
}
