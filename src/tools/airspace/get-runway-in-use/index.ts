// get_runway_in_use: runways in use from live traffic, and the wind-favoured runway.

import { defineTool } from "../../define-tool";
import { ADSB_HOSTS } from "../../../utils/adsb/reports";
import { AVIATION_WEATHER_HOST } from "../../../utils/weather/aviation-weather";
import { getRunwayInUse } from "./logic";
import { getRunwayInUseInput } from "./schema";

export const getRunwayInUseTool = defineTool({
  name: "get_runway_in_use",
  description:
    "Work out which runway directions are in use at an airport: aircraft seen landing and taking " +
    "off in live ADS-B data (within 10 NM, lined up with a runway), next to the direction the " +
    "surface wind favours. Inputs: icao; optional raw metar (default: the latest METAR). Runways " +
    "come from aviationweather.gov. Returns landing[] and takeoff[] (designators, aircraftCount, " +
    "aircraft), wind, windComponents[] (headwindKt, crosswindKt), favoredByWind and basis " +
    "(traffic, wind or none). Pairs well with: get_airport, get_metar_taf, get_airport_traffic.",
  input: getRunwayInUseInput,
  example: { icao: "LLBG" },
  network: [AVIATION_WEATHER_HOST, ...ADSB_HOSTS],
  run: (input) => getRunwayInUse(input),
});

export { getRunwayInUseInput, type GetRunwayInUseInput } from "./schema";
export type { RunwayInUseResult } from "./logic";
export type { RunwayUse, WindComponents } from "./runways";
export type { SurfaceWind } from "./wind";
