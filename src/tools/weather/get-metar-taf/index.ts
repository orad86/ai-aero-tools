// get_metar_taf: latest METAR and current TAF for an airport, decoded.

import { AVIATION_WEATHER_HOST } from "../../../utils/weather/aviation-weather";
import { defineTool } from "../../define-tool";
import { getMetarTaf } from "./logic";
import { getMetarTafInput } from "./schema";

export const getMetarTafTool = defineTool({
  name: "get_metar_taf",
  description:
    "Latest METAR and current TAF for an airport from NOAA's Aviation Weather Center, raw and decoded. " +
    "Inputs: icao (e.g. LLBG), optional metarHistoryHr (1-24) for earlier METARs. Returns metar " +
    "(observedAtUtc, wind directionDeg / speedKt / gustKt, visibilitySm, temperatureC, dewpointC, altimeterHpa, " +
    "weather, clouds with baseFt, ceilingFt, flightCategory), metarHistory, taf (validity and change-group periods " +
    "with the same fields) and station. Fails when the station has neither report. " +
    "Pairs well with: detect_weather_hazards, calculate_cloud_base, get_airport.",
  input: getMetarTafInput,
  example: { icao: "LLBG" },
  network: [AVIATION_WEATHER_HOST],
  run: (input) => getMetarTaf(input),
});

export { getMetarTafInput, type GetMetarTafInput } from "./schema";
export type { MetarTafResult } from "./logic";
