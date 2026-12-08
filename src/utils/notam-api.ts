// Notamify API client (https://api.notamify.com/api/v2/notams, NOTAMIFY_API_KEY). Returns the
// current NOTAMs for a location (today to tomorrow, all series), each with `geo` parsed from its
// Q-line and text. An empty list means Notamify has none; errors throw. Answers are cached in the
// optional DynamoDB cache (src/utils/cache.ts) for 12 hours.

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
const notamifyResponse = z.object({ notams: z.array(notamifyNotam).nullish() });

export type NotamifyNotam = z.infer<typeof notamifyNotam> & { geo: NotamGeo | null };

async function fetchFromNotamify(icao: string, apiKey: string): Promise<NotamifyNotam[]> {
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const searchParams = new URLSearchParams({
    locations: icao,
    starts_at: today.toISOString().replace("Z", ""),
    ends_at: tomorrow.toISOString().replace("Z", ""),
    page: "1",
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
  if (response.status === 404) return [];
  if (response.status === 401) throw new Error("Notamify rejected the API key (HTTP 401)");
  if (!response.ok) throw new Error(`Notamify answered HTTP ${String(response.status)}`);
  const body = notamifyResponse.parse(await response.json());
  return (body.notams ?? []).map((notam) => ({
    ...notam,
    geo: notam.icao_message ? parseNotamGeo(notam.icao_message, notam.message ?? undefined) : null,
  }));
}

/** Current NOTAMs for an airport or FIR from Notamify. Throws without NOTAMIFY_API_KEY or on failure. */
export async function getNotams(icaoCode: string): Promise<NotamifyNotam[]> {
  const icao = icaoCode.trim().toUpperCase();
  const apiKey = process.env.NOTAMIFY_API_KEY;
  if (!apiKey) throw new Error("NOTAMIFY_API_KEY is not set");
  const cacheKey = `notam:v2:${icao}`;
  const cached = await getCached<NotamifyNotam[]>(cacheKey);
  if (cached) return cached;
  try {
    const notams = await fetchFromNotamify(icao, apiKey);
    void setCache(cacheKey, notams, TIMEOUTS.NOTAM_CACHE, { dataType: "notam", icaoCode: icao });
    return notams;
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "TimeoutError"
        ? "timed out"
        : error instanceof Error
          ? error.message
          : String(error);
    throw new Error(`Notamify NOTAMs for ${icao} failed: ${reason}`);
  }
}
