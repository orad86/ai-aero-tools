// get_airport: one airport's details.

import { defineTool } from "../../define-tool";
import { AVIATION_WEATHER_HOST } from "../../../utils/weather/aviation-weather";
import { getAirport } from "./logic";
import { getAirportInput } from "./schema";

export const getAirportTool = defineTool({
  name: "get_airport",
  description:
    "Look up one airport by ICAO code. Returns name, IATA code, country, position, elevationFt, " +
    "magneticVariationDeg (WMM2025), runways[] (designators, lengthFt, widthFt, surface) and " +
    "frequencies[] from aviationweather.gov. When the API has no record or does not answer, the " +
    "bundled OurAirports entry gives position and type only (source and notes say so). Pairs well " +
    "with: find_nearby_airports, get_metar_taf, get_runway_in_use, get_notams.",
  input: getAirportInput,
  example: { icao: "LLBG" },
  network: [AVIATION_WEATHER_HOST],
  run: (input) => getAirport(input),
});

export { getAirportInput, type GetAirportInput } from "./schema";
export type { AirportResult } from "./logic";
export type { Frequency, Runway } from "./awc-airport";
