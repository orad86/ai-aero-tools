// get_sunrise_sunset: sun times for a place and day (no network).

import { defineTool } from "../../define-tool";
import { getSunriseSunset } from "./logic";
import { getSunriseSunsetInput } from "./schema";

export const getSunriseSunsetTool = defineTool({
  name: "get_sunrise_sunset",
  description:
    "Sunrise, sunset, start and end of civil twilight and solar noon (ISO 8601 UTC) for a latitude, " +
    "longitude and day, plus dayLengthMin. Computed with the NOAA solar position algorithm, no " +
    "network; null times with a note under the midnight sun or in polar night. Night as 14 CFR 1.1 " +
    "defines it runs from the end of evening to the start of morning civil twilight. Pairs well with: " +
    "get_airport, generate_nav_log.",
  input: getSunriseSunsetInput,
  example: { latitude: 32.0114, longitude: 34.8867, date: "2026-12-07" },
  run: (input) => getSunriseSunset(input),
});

export { getSunriseSunsetInput, type GetSunriseSunsetInput } from "./schema";
export type { SunriseSunsetResult } from "./logic";
