// get_winds_aloft: forecast wind and temperature at a flight level along a route.

import { defineTool } from "../../define-tool";
import { getWindsAloft } from "./logic";
import { OPEN_METEO_HOST } from "../../../utils/weather/open-meteo";
import { getWindsAloftInput } from "./schema";

export const getWindsAloftTool = defineTool({
  name: "get_winds_aloft",
  description:
    "Forecast wind and temperature at a flight level for up to 20 points, from NOAA GFS (via Open-Meteo), " +
    "interpolated between pressure levels at the flight level's standard pressure. Inputs: points " +
    "(latitude, longitude, optional identifier), flightLevel (10-530), optional timeUtc (default the current hour, up to 16 days ahead). " +
    "Returns per-point windDirectionDeg, windSpeedKt, temperatureC, isaDeviationC, a summary (vector-mean wind, " +
    "max wind) and the URL of a WAFS wind chart that shows the points, for reference (WAFC London when they are all on it, otherwise NOAA AWC; get_weather_chart returns the image). " +
    "Pairs well with: calculate_e6b, calculate_optimal_altitude, get_weather_chart.",
  input: getWindsAloftInput,
  example: {
    points: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 34.8751, longitude: 33.6249, identifier: "LCLK" },
    ],
    flightLevel: 340,
  },
  network: [OPEN_METEO_HOST],
  run: (input) => getWindsAloft(input),
});

export { getWindsAloftInput, type GetWindsAloftInput } from "./schema";
export type { PointWind, WindsAloftResult } from "./logic";
