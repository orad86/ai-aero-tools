// analyze_sigwx_charts: the SIGWX chart for a route as an image for the calling model, plus SIGMETs near it.

import { AVIATION_WEATHER_HOST } from "../../../utils/weather/aviation-weather";
import { defineTool } from "../../define-tool";
import { analyzeSigwxCharts } from "./logic";
import { analyzeSigwxChartsInput } from "./schema";

export const analyzeSigwxChartsTool = defineTool({
  name: "analyze_sigwx_charts",
  description:
    "Returns the WAFS significant weather (SIGWX) chart for a route as an image for you to read, with a reading " +
    "guide naming the route, plus the official SIGMETs in force near it. Inputs: routePoints, optional chartArea " +
    "(eur = EUR FL100-450 from NOAA AWC, falling back to WAFC London via en.vedur.is; middle_east = NOAA AWC Middle East; " +
    "nat = North Atlantic FL100-450; a-m = a WAFS high-level area, FL250 and up; auto = the smallest high-level area holding the route, for long-haul), " +
    "validTimeUtc, sigmetRadiusNm, includeImage (false: URL and metadata only). A chart file not updated for over " +
    "30 hours is skipped as stale. Returns chart (url, area, levels, issuer, lastModifiedUtc), images, readingGuide, " +
    "sigmets and notes. Read the chart's printed valid time. " +
    "Pairs well with: get_weather_chart, detect_weather_hazards, generate_weather_charts.",
  input: analyzeSigwxChartsInput,
  example: {
    routePoints: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 37.9364, longitude: 23.9445, identifier: "LGAV" },
    ],
  },
  network: [AVIATION_WEATHER_HOST, "en.vedur.is"],
  run: (input) => analyzeSigwxCharts(input),
});

export { analyzeSigwxChartsInput, type AnalyzeSigwxChartsInput } from "./schema";
export type { SigwxAnalysisResult } from "./logic";
