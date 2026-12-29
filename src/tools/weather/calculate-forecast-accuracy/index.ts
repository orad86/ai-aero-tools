// calculate_forecast_accuracy: day-ahead model wind against the METARs of an airport.

import { METAR_ARCHIVE_HOST } from "../../../utils/weather/metar-archive";
import { OPEN_METEO_PREVIOUS_RUNS_HOST } from "../../../utils/weather/open-meteo";
import { defineTool } from "../../define-tool";
import { calculateForecastAccuracy } from "./logic";
import { calculateForecastAccuracyInput } from "./schema";

export const calculateForecastAccuracyTool = defineTool({
  name: "calculate_forecast_accuracy",
  description:
    "How the surface wind forecast one day ahead by a weather model (Open-Meteo, not the TAF) compared with the METARs " +
    "at an airport over past months or years. Inputs: icao, optional startDate / endDate (default the last two years). " +
    "Returns overall and per season and 6-hour UTC block: speedBiasKt (forecast minus observed, negative = forecast too " +
    "low), speedMeanAbsoluteErrorKt, directionBiasDeg, directionMeanAbsoluteErrorDeg, mean speeds and sampleCount, with " +
    "flags on blocks with few hours. Wind only, no gusts. Pairs well with: get_weather_forecast, get_runway_in_use.",
  input: calculateForecastAccuracyInput,
  example: { icao: "LLBG", startDate: "2024-12-01", endDate: "2026-11-30" },
  network: [METAR_ARCHIVE_HOST, OPEN_METEO_PREVIOUS_RUNS_HOST],
  run: (input) => calculateForecastAccuracy(input),
});

export { calculateForecastAccuracyInput, type CalculateForecastAccuracyInput } from "./schema";
export { clearForecastAccuracyCache, type ForecastAccuracyResult } from "./logic";
export type { AccuracyBlock, Season, WindAccuracy } from "./statistics";
