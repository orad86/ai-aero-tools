// Open-Meteo API client (https://open-meteo.com/en/docs). Hourly data for several locations in one
// request, times in UTC, wind in knots. Data licence: CC BY 4.0, "Weather data by Open-Meteo.com".

import { z } from "zod";

import type { GeoPoint } from "../geodesy";
import { HttpStatusError, withRetry } from "../retry";
import { USER_AGENT } from "../user-agent";

export const OPEN_METEO_HOST = "api.open-meteo.com";
/** Past forecasts by lead time (https://open-meteo.com/en/docs/previous-runs-api), from January 2024. */
export const OPEN_METEO_PREVIOUS_RUNS_HOST = "previous-runs-api.open-meteo.com";
const TIMEOUT_MS = 15_000;

/** GET `url` as JSON, tried twice. */
function getJson(url: string): Promise<unknown> {
  return withRetry(async () => {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return (await response.json()) as unknown;
    const detail = await response.text().catch(() => "");
    throw new HttpStatusError(
      `Open-Meteo answered HTTP ${String(response.status)}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
      response,
    );
  });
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
  const body = await getJson(
    `https://${OPEN_METEO_HOST}/v1/${params.endpoint}?${query.toString()}`,
  );
  const locations = z.array(hourlyLocation).parse(Array.isArray(body) ? body : [body]);
  if (locations.length !== params.points.length) {
    throw new Error(
      `Open-Meteo returned ${String(locations.length)} locations for ${String(params.points.length)} points`,
    );
  }
  return locations;
}

/**
 * What the best-match models had predicted for each past hour one day (24 hours) before it, from the first
 * hour of `startDate` to the last of `endDate` (YYYY-MM-DD, UTC). Returned under the plain variable names.
 */
export async function fetchDayAheadHourly(params: {
  point: GeoPoint;
  variables: readonly string[];
  startDate: string;
  endDate: string;
}): Promise<HourlyLocation> {
  const suffix = "_previous_day1";
  const query = new URLSearchParams({
    latitude: params.point.latitude.toFixed(4),
    longitude: params.point.longitude.toFixed(4),
    hourly: params.variables.map((variable) => variable + suffix).join(","),
    wind_speed_unit: "kn",
    timezone: "GMT",
    start_date: params.startDate,
    end_date: params.endDate,
  });
  const body = await getJson(
    `https://${OPEN_METEO_PREVIOUS_RUNS_HOST}/v1/forecast?${query.toString()}`,
  );
  const { elevation, hourly } = hourlyLocation.parse(body);
  const { time, ...series } = hourly;
  const renamed = Object.entries(series).map(([name, values]) => [
    name.replace(suffix, ""),
    values,
  ]);
  return {
    elevation,
    hourly: { time, ...Object.fromEntries(renamed) } as HourlyLocation["hourly"],
  };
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
