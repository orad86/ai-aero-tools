// get_weather_forecast: hourly surface forecast for airports or points.

import { OPEN_METEO_HOST } from "../../../utils/weather/open-meteo";
import { defineTool } from "../../define-tool";
import { getWeatherForecast } from "./logic";
import { getWeatherForecastInput } from "./schema";

export const getWeatherForecastTool = defineTool({
  name: "get_weather_forecast",
  description:
    "Hourly model forecast (Open-Meteo) for up to 10 airports or points over a window of up to 48 hours. " +
    "Inputs: locations (icao, or latitude/longitude with an optional name), optional startUtc / endUtc (default " +
    "the next 6 hours). Returns, per location and hour, temperatureC, dewpointC, wind directionDeg / speedKt / gustKt, " +
    "visibilitySm, low/mid/high cloud cover percent, precipitationMm, pressureMslHpa, freezingLevelFt and the WMO " +
    "weather; plus a summary of the worst values and any thunderstorm, freezing precipitation, fog or snow. " +
    "Model output, not a TAF. Pairs well with: get_metar_taf, get_winds_aloft.",
  input: getWeatherForecastInput,
  example: { locations: [{ icao: "LLBG" }, { icao: "LCLK" }] },
  network: [OPEN_METEO_HOST],
  run: (input) => getWeatherForecast(input),
});

export { getWeatherForecastInput, type GetWeatherForecastInput } from "./schema";
export type { ForecastHour, LocationForecast, WeatherForecastResult } from "./logic";
export type { ForecastSummary } from "./summary";
