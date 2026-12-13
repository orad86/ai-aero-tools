// Open-Meteo API client (https://open-meteo.com/en/docs). Hourly data for several locations in one
// request, times in UTC, wind in knots. Data licence: CC BY 4.0, "Weather data by Open-Meteo.com".
// A request answered HTTP 429 (too many requests) or 503 is retried once, after Retry-After (at most
// 5 s) or 1 s.

import { z } from "zod";

import type { GeoPoint } from "../geodesy";
import { USER_AGENT } from "../user-agent";

export const OPEN_METEO_HOST = "api.open-meteo.com";
const TIMEOUT_MS = 15_000;
/** HTTP statuses worth one retry: rate limited, or briefly unavailable. */
const RETRY_STATUSES = new Set([429, 503]);
const DEFAULT_RETRY_MS = 1_000;
const MAX_RETRY_MS = 5_000;

/** Wait before the retry: Retry-After in seconds when given, at most MAX_RETRY_MS. */
function retryDelayMs(response: Response): number {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1000, MAX_RETRY_MS)
    : DEFAULT_RETRY_MS;
}

/** GET `url` once more after a 429 or 503. */
async function getWithRetry(url: string): Promise<Response> {
  const get = () =>
    fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  const first = await get();
  if (!RETRY_STATUSES.has(first.status)) return first;
  await new Promise((resolve) => setTimeout(resolve, retryDelayMs(first)));
  return get();
}

const hourlyLocation = z.object({
  elevation: z.number().nullish(),
  hourly: z.object({ time: z.array(z.string()) }).catchall(z.array(z.number().nullable())),
});

export type HourlyLocation = z.infer<typeof hourlyLocation>;

/** "2026-12-08T12:00" (Open-Meteo hour format, UTC). */
export function openMeteoHour(time: Date): string {
  return time.toISOString().slice(0, 13) + ":00";
}

/**
 * Hourly variables for each point between two hours (inclusive). `endpoint` is the API path,
 * e.g. "forecast" (best-match models) or "gfs". Returns one entry per point, in order.
 */
export async function fetchHourly(params: {
  endpoint: "forecast" | "gfs";
  points: readonly GeoPoint[];
  variables: readonly string[];
  startHour: string;
  endHour: string;
}): Promise<HourlyLocation[]> {
  const query = new URLSearchParams({
    latitude: params.points.map((point) => point.latitude.toFixed(4)).join(","),
    longitude: params.points.map((point) => point.longitude.toFixed(4)).join(","),
    hourly: params.variables.join(","),
    wind_speed_unit: "kn",
    timezone: "GMT",
    start_hour: params.startHour,
    end_hour: params.endHour,
  });
  const response = await getWithRetry(
    `https://${OPEN_METEO_HOST}/v1/${params.endpoint}?${query.toString()}`,
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Open-Meteo answered HTTP ${String(response.status)}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
    );
  }
  const body: unknown = await response.json();
  const locations = z.array(hourlyLocation).parse(Array.isArray(body) ? body : [body]);
  if (locations.length !== params.points.length) {
    throw new Error(
      `Open-Meteo returned ${String(locations.length)} locations for ${String(params.points.length)} points`,
    );
  }
  return locations;
}

/** Value of an hourly variable at an index; null when missing. */
export function hourlyValue(
  location: HourlyLocation,
  variable: string,
  index: number,
): number | null {
  const values = location.hourly[variable];
  return Array.isArray(values) ? (values[index] ?? null) : null;
}
