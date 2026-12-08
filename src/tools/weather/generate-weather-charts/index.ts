// generate_weather_charts: chart images laid out as an HTML fragment.

import { defineTool } from "../../define-tool";
import { CHART_ALLOWED_DOMAINS } from "../../../utils/weather/chart-image";
import { generateWeatherCharts } from "./logic";
import { generateWeatherChartsInput } from "./schema";

export const generateWeatherChartsTool = defineTool({
  name: "generate_weather_charts",
  description:
    "Lays out weather chart images (e.g. SIGWX and wind charts) as an HTML fragment with titles, validity, captions " +
    "and sources, the images embedded as data URLs. Inputs: charts (title, url, optional validTime, source, " +
    `description). Only https URLs on ${CHART_ALLOWED_DOMAINS.join(", ")} are fetched; others are returned in skippedCharts. ` +
    "Returns formattedHtml, charts (isEmbedded, note) and skippedCharts; pass the output to generate_flight_briefing as weatherCharts. " +
    "Pairs well with: analyze_sigwx_charts, get_winds_aloft, generate_flight_briefing.",
  input: generateWeatherChartsInput,
  example: {
    charts: [
      {
        title: "SIGWX FL100-450 EUR",
        url: "https://aviationweather.gov/data/products/fax/F24_sigwx_mid_eur.gif",
        source: "WAFC via NOAA AWC",
      },
    ],
  },
  network: CHART_ALLOWED_DOMAINS,
  run: (input) => generateWeatherCharts(input),
});

export {
  generateWeatherChartsInput,
  type ChartInput,
  type GenerateWeatherChartsInput,
} from "./schema";
export { CHART_ALLOWED_DOMAINS, isAllowedChartUrl } from "../../../utils/weather/chart-image";
export type { WeatherChartsResult } from "./logic";
