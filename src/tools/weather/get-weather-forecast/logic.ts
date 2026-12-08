import { loadAirports } from "../../../data/loaders";
import { round, type GeoPoint } from "../../../utils/geodesy";
import {
  fetchHourly,
  hourlyValue,
  openMeteoHour,
  type HourlyLocation,
} from "../../../utils/weather/open-meteo";
import type { ForecastLocation, GetWeatherForecastInput } from "./schema";
import { summarizeForecast, type ForecastSummary } from "./summary";
import { describeWeatherCode } from "./wmo";

export const FORECAST_SOURCE = "Open-Meteo best-match weather models (open-meteo.com, CC BY 4.0)";
const MS_PER_HOUR = 3_600_000;
const DEFAULT_WINDOW_HR = 6;
const MAX_WINDOW_HR = 48;
const MAX_DAYS_AHEAD = 16;
const FT_PER_M = 3.28084;
const M_PER_SM = 1609.344;

const VARIABLES = [
  "temperature_2m",
  "dew_point_2m",
  "weather_code",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "visibility",
  "cloud_cover_low",
  "cloud_cover_mid",
  "cloud_cover_high",
  "precipitation",
  "pressure_msl",
  "freezing_level_height",
] as const;

export interface ForecastHour {
  timeUtc: string;
  temperatureC: number | null;
  dewpointC: number | null;
  windDirectionDeg: number | null;
  windSpeedKt: number | null;
  windGustKt: number | null;
  visibilitySm: number | null;
  /** Cloud cover by layer, percent of sky: low up to 3 km (~10,000 ft), mid 3-8 km, high above 8 km. */
  cloudCoverLowPct: number | null;
  cloudCoverMidPct: number | null;
  cloudCoverHighPct: number | null;
  precipitationMm: number | null;
  pressureMslHpa: number | null;
  freezingLevelFt: number | null;
  weatherCode: number | null;
  weather: string | null;
}

export interface LocationForecast {
  label: string;
  latitude: number;
  longitude: number;
  /** Elevation of the model grid cell, feet. */
  modelElevationFt: number | null;
  hours: ForecastHour[];
}

export interface WeatherForecastResult {
  startUtc: string;
  endUtc: string;
  locations: LocationForecast[];
  summary: ForecastSummary;
  source: string;
}

interface ResolvedLocation extends GeoPoint {
  label: string;
}

async function resolveLocations(locations: ForecastLocation[]): Promise<ResolvedLocation[]> {
  const needsAirports = locations.some((location) => location.icao !== undefined);
  const airports = needsAirports ? await loadAirports() : [];
  return locations.map((location, index) => {
    if (location.icao === undefined) {
      return {
        label: location.name ?? `point ${String(index + 1)}`,
        latitude: location.latitude ?? 0,
        longitude: location.longitude ?? 0,
      };
    }
    const airport = airports.find((candidate) => candidate.icao === location.icao);
    if (!airport)
      throw new Error(`Unknown airport ${location.icao}: give its latitude and longitude instead.`);
    return { label: airport.icao, latitude: airport.lat, longitude: airport.lon };
  });
}

function forecastWindow(input: GetWeatherForecastInput, now: Date): { start: Date; end: Date } {
  const floorHour = (time: Date) =>
    new Date(Math.floor(time.getTime() / MS_PER_HOUR) * MS_PER_HOUR);
  const start = floorHour(input.startUtc ? new Date(input.startUtc) : now);
  const end = floorHour(
    input.endUtc
      ? new Date(input.endUtc)
      : new Date(start.getTime() + DEFAULT_WINDOW_HR * MS_PER_HOUR),
  );
  const spanHr = (end.getTime() - start.getTime()) / MS_PER_HOUR;
  if (spanHr < 0) throw new Error("endUtc must be after startUtc.");
  if (spanHr > MAX_WINDOW_HR)
    throw new Error(
      `The window is ${String(spanHr)} h; the maximum is ${String(MAX_WINDOW_HR)} h. Split the request.`,
    );
  const latest = now.getTime() + MAX_DAYS_AHEAD * 24 * MS_PER_HOUR;
  if (end.getTime() > latest) throw new Error("The forecast reaches at most 16 days ahead.");
  return { start, end };
}

const roundOrNull = (value: number | null, decimals = 0) =>
  value === null ? null : round(value, decimals);

function readHour(location: HourlyLocation, index: number): ForecastHour {
  const value = (variable: (typeof VARIABLES)[number]) => hourlyValue(location, variable, index);
  const visibilityM = value("visibility");
  const freezingLevelM = value("freezing_level_height");
  const weatherCode = value("weather_code");
  return {
    timeUtc: `${location.hourly.time[index] ?? ""}:00Z`,
    temperatureC: roundOrNull(value("temperature_2m"), 1),
    dewpointC: roundOrNull(value("dew_point_2m"), 1),
    windDirectionDeg: value("wind_direction_10m"),
    windSpeedKt: roundOrNull(value("wind_speed_10m")),
    windGustKt: roundOrNull(value("wind_gusts_10m")),
    visibilitySm: visibilityM === null ? null : round(visibilityM / M_PER_SM, 1),
    cloudCoverLowPct: value("cloud_cover_low"),
    cloudCoverMidPct: value("cloud_cover_mid"),
    cloudCoverHighPct: value("cloud_cover_high"),
    precipitationMm: roundOrNull(value("precipitation"), 1),
    pressureMslHpa: roundOrNull(value("pressure_msl")),
    freezingLevelFt:
      freezingLevelM === null ? null : Math.round((freezingLevelM * FT_PER_M) / 100) * 100,
    weatherCode,
    weather: describeWeatherCode(weatherCode),
  };
}

/** Hourly surface forecast for each location over a window of up to 48 hours, with a summary across all. */
export async function getWeatherForecast(
  input: GetWeatherForecastInput,
  now = new Date(),
): Promise<WeatherForecastResult> {
  const { start, end } = forecastWindow(input, now);
  const resolved = await resolveLocations(input.locations);
  const raw = await fetchHourly({
    endpoint: "forecast",
    points: resolved,
    variables: VARIABLES,
    startHour: openMeteoHour(start),
    endHour: openMeteoHour(end),
  });
  const locations = resolved.map((location, index): LocationForecast => {
    const data = raw[index];
    const elevationM = data?.elevation ?? null;
    return {
      label: location.label,
      latitude: location.latitude,
      longitude: location.longitude,
      modelElevationFt: elevationM === null ? null : Math.round(elevationM * FT_PER_M),
      hours: data ? data.hourly.time.map((_, hourIndex) => readHour(data, hourIndex)) : [],
    };
  });
  return {
    startUtc: start.toISOString(),
    endUtc: end.toISOString(),
    locations,
    summary: summarizeForecast(locations),
    source: FORECAST_SOURCE,
  };
}
