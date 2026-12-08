// analyze_sigwx_charts: LLM reading of a SIGWX chart along a route, plus SIGMETs in force near it.

import { AVIATION_WEATHER_HOST } from "../../../utils/weather/aviation-weather";
import { defineTool } from "../../define-tool";
import { analyzeSigwxCharts } from "./logic";
import { analyzeSigwxChartsInput } from "./schema";

export const analyzeSigwxChartsTool = defineTool({
  name: "analyze_sigwx_charts",
  description:
    "Reads a WAFS significant weather (SIGWX) chart with an OpenAI vision model and reports what is drawn near a route: " +
    "CB areas, turbulence, icing, jet streams, tropopause, volcano and cyclone symbols, with flight levels as printed. " +
    "Inputs: routePoints, optional chartArea (eur = EUR FL100-450 from NOAA AWC, falling back to WAFC London via en.vedur.is; middle_east), validTimeUtc, sigmetRadiusNm. " +
    "A chart file not updated for over 30 hours is skipped as stale. Returns chart (url, area, levels, issuer, lastModifiedUtc), reading (title, issued and valid times, featuresNearRoute, summary), " +
    "method and the official SIGMETs in force near the route. The reading is an interpretation: check it against the chart. " +
    "Needs OPENAI_API_KEY. Pairs well with: generate_weather_charts, detect_weather_hazards.",
  input: analyzeSigwxChartsInput,
  example: {
    routePoints: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 37.9364, longitude: 23.9445, identifier: "LGAV" },
    ],
  },
  requiresEnv: ["OPENAI_API_KEY"],
  network: [AVIATION_WEATHER_HOST, "en.vedur.is", "api.openai.com"],
  run: (input) => analyzeSigwxCharts(input),
});

export { analyzeSigwxChartsInput, type AnalyzeSigwxChartsInput } from "./schema";
export type { SigwxAnalysisResult } from "./logic";
