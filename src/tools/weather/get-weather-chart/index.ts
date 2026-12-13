// get_weather_chart: official SIGWX and wind/temperature charts as images, for the calling model to read.

import { defineTool } from "../../define-tool";
import { CHART_ALLOWED_DOMAINS } from "../../../utils/weather/chart-image";
import { getWeatherChart } from "./logic";
import { getWeatherChartInput } from "./schema";

export const getWeatherChartTool = defineTool({
  name: "get_weather_chart",
  description:
    "Fetches official WAFS charts and returns them as images for you to read, with a reading guide. " +
    "chart sigwx: the significant weather chart (chartArea eur, middle_east or nat: FL100-450, NOAA AWC, then WAFC London for eur; " +
    "a-m: a WAFS high-level area, FL250 and up; auto: the smallest high-level area holding routePoints, for long-haul). " +
    "chart winds_aloft: wind/temperature charts for 1-3 flightLevels (nearest published level) along routePoints: " +
    "WAFC London EUR/NAT (ippc.no) when every point is on it, otherwise the smallest NOAA AWC WAFS area holding them " +
    "(or give area); FL050-FL630. Picks the chart valid nearest validTimeUtc (default: the current time). Returns charts (title, url, " +
    "source, area, flightLevel, runUtc, validUtc, lastModifiedUtc), images (PNG/GIF), readingGuide and notes. " +
    "includeImage false returns URLs and metadata only. Read the valid time printed on each chart. " +
    "Pairs well with: get_winds_aloft, analyze_sigwx_charts, generate_weather_charts.",
  input: getWeatherChartInput,
  example: {
    chart: "winds_aloft",
    routePoints: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 37.9364, longitude: 23.9445, identifier: "LGAV" },
    ],
    flightLevels: [100],
  },
  network: CHART_ALLOWED_DOMAINS,
  run: (input) => getWeatherChart(input),
});

export { getWeatherChartInput, type GetWeatherChartInput } from "./schema";
export type { ChartInfo, WeatherChartResult } from "./logic";
