// get_airspace_density: live traffic count in a circle.

import { defineTool } from "../../define-tool";
import { ADSB_HOSTS } from "../../../utils/adsb/reports";
import { getAirspaceDensity } from "./logic";
import { getAirspaceDensityInput } from "./schema";

export const getAirspaceDensityTool = defineTool({
  name: "get_airspace_density",
  description:
    "Count live aircraft in a circle (latitude, longitude, radiusNm default 50) from community ADS-B " +
    "data (adsb.lol, then adsb.fi, then OpenSky), optionally between minAltitudeFt and " +
    "maxAltitudeFt (pressure altitude). Returns aircraftCount, airborneCount, onGroundCount, " +
    "areaSqNm, densityPer1000SqNm and altitudeBands[] (10,000 ft bands). Pairs well with: " +
    "get_airport_traffic, find_nearby_airports.",
  input: getAirspaceDensityInput,
  example: { latitude: 32.0, longitude: 34.9, radiusNm: 50 },
  network: ADSB_HOSTS,
  run: (input) => getAirspaceDensity(input),
});

export { getAirspaceDensityInput, type GetAirspaceDensityInput } from "./schema";
export type { AirspaceDensityResult, AltitudeBand } from "./logic";
