// The North Atlantic track messages as the FAA NOTAM Management Service publishes them
// (https://nms.aim.faa.gov/datanat/nat.json, keyless, US Government). Each entry is one part of
// a Shanwick (EGGX) or Gander (CZQX) track message. Kept 10 minutes: the tracks change twice a day.

import { z } from "zod";

import { LRUCache } from "../../../utils/lru-cache";
import { USER_AGENT } from "../../../utils/user-agent";

export const NAT_FEED_HOST = "nms.aim.faa.gov";
const NAT_FEED_URL = `https://${NAT_FEED_HOST}/datanat/nat.json`;
const TIMEOUT_MS = 15_000;
const CACHE_TTL_MS = 10 * 60 * 1000;

const feedEntry = z.object({
  notam_number_formatted: z.string(),
  icao_id: z.string(),
  part_no: z.union([z.number(), z.string()]).nullish(),
  start_datetime: z.string().nullish(),
  end_datetime: z.string().nullish(),
  condition_message: z.string(),
});
const feed = z.array(feedEntry);

export type FeedEntry = z.infer<typeof feedEntry>;

const cache = new LRUCache<string, FeedEntry[]>(1, CACHE_TTL_MS);

/** Clears the cached feed (tests). */
export function clearTrackFeedCache(): void {
  cache.clear();
}

/** Every part of every track message in the feed. Throws when the feed cannot be read. */
export async function fetchTrackFeed(): Promise<FeedEntry[]> {
  const cached = cache.get(NAT_FEED_URL);
  if (cached) return cached;
  let response: Response;
  try {
    response = await fetch(NAT_FEED_URL, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new Error(
      timedOut
        ? "the FAA track feed timed out"
        : `the FAA track feed is unreachable: ${String(error)}`,
    );
  }
  if (!response.ok) throw new Error(`the FAA track feed answered HTTP ${String(response.status)}`);
  const entries = feed.parse(await response.json());
  cache.set(NAT_FEED_URL, entries);
  return entries;
}
