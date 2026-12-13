// SkyLink NOTAM API client (https://skylinkapi.com/docs/v31/notams/, SKYLINK_NOTAM_API_KEY).
// GET https://data.skylinkapi.com/v3.1/notams/{icao} with the key in the x-api-key header. The
// feed is FAA SWIM (international NOTAMs that reach the FAA system), so it is strongest in the US.
// An airport query also returns the NOTAMs of its FIR; a FIR query returns the FIR's own. Expired
// NOTAMs are never returned, and an empty list is a normal answer. Answers are kept 5 minutes in
// memory (the provider recommends 2-5 minute caching) so repeated calls do not spend the quota.
// The free plan allows 2 requests per second: requests start at least 550 ms apart in this process,
// and one answered HTTP 429 (another process sharing the key) is tried once more in the next slot.

import { z } from "zod";

import { LRUCache } from "../lru-cache";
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
const skylinkResponse = z.object({ notams: z.array(skylinkNotam).nullish() });

export type SkylinkNotam = z.infer<typeof skylinkNotam>;

const cache = new LRUCache<string, SkylinkNotam[]>(500, CACHE_TTL_MS);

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

function failure(status: number): Error {
  if (status === 401) return new Error("SkyLink rejected the API key (HTTP 401)");
  if (status === 403) return new Error("the SkyLink plan does not include NOTAMs (HTTP 403)");
  if (status === 429) return new Error("SkyLink rate limit or quota reached (HTTP 429)");
  return new Error(`SkyLink answered HTTP ${String(status)}`);
}

async function get(icao: string, apiKey: string): Promise<Response> {
  try {
    return await fetch(`https://${SKYLINK_HOST}/v3.1/notams/${encodeURIComponent(icao)}`, {
      headers: { "x-api-key": apiKey, "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new Error(timedOut ? "SkyLink timed out" : `SkyLink unreachable: ${String(error)}`);
  }
}

/** NOTAMs in force for an airport or FIR from SkyLink. Throws without the key or on failure. */
export async function fetchSkylinkNotams(icao: string): Promise<SkylinkNotam[]> {
  const apiKey = process.env[SKYLINK_KEY_ENV];
  if (!apiKey) throw new Error(`${SKYLINK_KEY_ENV} is not set`);
  const cached = cache.get(icao);
  if (cached) return cached;
  const request = () => paced(() => get(icao, apiKey));
  let response = await request();
  if (response.status === 429) response = await request();
  if (!response.ok) throw failure(response.status);
  const notams = skylinkResponse.parse(await response.json()).notams ?? [];
  cache.set(icao, notams);
  return notams;
}
