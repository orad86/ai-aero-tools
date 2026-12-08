// detect_weather_hazards: reported and forecast hazards at and around an airport.

import { AVIATION_WEATHER_HOST } from "../../../utils/weather/aviation-weather";
import { defineTool } from "../../define-tool";
import { detectWeatherHazards } from "./logic";
import { detectWeatherHazardsInput } from "./schema";

export const detectWeatherHazardsTool = defineTool({
  name: "detect_weather_hazards",
  description:
    "Lists weather hazards at and around an airport from official reports (NOAA Aviation Weather Center): " +
    "thunderstorms, freezing precipitation, hail, squalls, volcanic ash, dust or sand storms, IFR / LIFR conditions, " +
    "wind shear and gusts in the METAR and TAF; an observation worse than the TAF forecast; SIGMETs within radiusNm; " +
    "and pilot reports of moderate or greater turbulence or icing. Inputs: icao, optional radiusNm (default 100), " +
    "pirepHistoryHr (default 3). Returns hazards (type, source, description, intensity as reported, times, distanceNm, " +
    "levels, raw text), countsBySource and summary. Pairs well with: get_metar_taf, detect_icing_risk, check_precipitation.",
  input: detectWeatherHazardsInput,
  example: { icao: "LLBG" },
  network: [AVIATION_WEATHER_HOST],
  run: (input) => detectWeatherHazards(input),
});

export { detectWeatherHazardsInput, type DetectWeatherHazardsInput } from "./schema";
export type { WeatherHazardsResult } from "./logic";
export type { WeatherHazard } from "./types";
