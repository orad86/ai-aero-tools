// NOAA AWC WAFS wind/temperature chart files: one per area, flight level and forecast hour (F06-F36)
// of the latest run. Files appear about 4 hours after the run, so the run is inferred from the time
// (or from a file's Last-Modified) and the forecast hour chosen whose valid time is nearest the one asked.

import { CHART_URLS } from "../../../config/constants";
import { fetchChartImage } from "../../../utils/weather/chart-image";
import type { AwcWindArea } from "./wind-chart-areas";

const HOUR_MS = 3_600_000;
const RUN_INTERVAL_HR = 6;
/** Hours after a run before its files can be expected on the server. */
const PUBLISH_DELAY_HR = 4;
/** Hours after a run by which a file's Last-Modified falls (they appear about 3.75 h after it). */
const LAST_MODIFIED_LAG_HR = 1;

export const AWC_WIND_FLIGHT_LEVELS: readonly number[] = CHART_URLS.AWC_WIND.FLIGHT_LEVELS;
const FORECAST_HOURS: readonly number[] = CHART_URLS.AWC_WIND.FORECAST_HOURS;

function floorToRun(time: number): Date {
  const interval = RUN_INTERVAL_HR * HOUR_MS;
  return new Date(Math.floor(time / interval) * interval);
}

/** The latest run whose files should be published at `now`. */
export function expectedLatestRun(now: Date): Date {
  return floorToRun(now.getTime() - PUBLISH_DELAY_HR * HOUR_MS);
}

/** The run a file belongs to, from its Last-Modified time. */
export function runFromLastModified(lastModifiedUtc: string): Date {
  return floorToRun(Date.parse(lastModifiedUtc) - LAST_MODIFIED_LAG_HR * HOUR_MS);
}

/** The forecast hour of `run` whose valid time is nearest `validTime`. */
export function nearestForecastHour(run: Date, validTime: Date): number {
  const wanted = (validTime.getTime() - run.getTime()) / HOUR_MS;
  return FORECAST_HOURS.reduce(
    (best, hour) => (Math.abs(hour - wanted) < Math.abs(best - wanted) ? hour : best),
    FORECAST_HOURS[0] ?? 24,
  );
}

export function awcWindChartUrl(area: AwcWindArea, flightLevel: number, forecastHour: number) {
  const hour = String(forecastHour).padStart(2, "0");
  const level = String(flightLevel).padStart(3, "0");
  return `${CHART_URLS.AWC_WIND.BASE}/F${hour}_wind_${level}_${area}.gif`;
}

export const addHours = (time: Date, hours: number) => new Date(time.getTime() + hours * HOUR_MS);

/** The AWC chart for `time`: picked from the expected latest run, then re-picked from Last-Modified. */
export async function loadAwcWindChart(
  area: AwcWindArea,
  level: number,
  times: { time: Date; now: Date },
) {
  const { time, now } = times;
  let run = expectedLatestRun(now);
  let hour = nearestForecastHour(run, time);
  let url = awcWindChartUrl(area, level, hour);
  let image = await fetchChartImage(url);
  if (image.isEmbedded && image.lastModifiedUtc) {
    const actualRun = runFromLastModified(image.lastModifiedUtc);
    const actualHour = nearestForecastHour(actualRun, time);
    run = actualRun;
    if (actualHour !== hour) {
      hour = actualHour;
      url = awcWindChartUrl(area, level, hour);
      image = await fetchChartImage(url);
    }
  }
  if (!image.isEmbedded) throw new Error(`${url} not loaded: ${image.reason}`);
  return { image, run, hour, url };
}

/** The AWC chart URL for `time` from the run expected at `now` (no download), with its valid time. */
export function expectedAwcWindChart(
  area: AwcWindArea,
  level: number,
  times: { time: Date; now: Date },
) {
  const run = expectedLatestRun(times.now);
  const hour = nearestForecastHour(run, times.time);
  return { url: awcWindChartUrl(area, level, hour), run, validUtc: addHours(run, hour) };
}
