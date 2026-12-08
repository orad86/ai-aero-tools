// get_airport_traffic: live aircraft around an airport.

import { defineTool } from "../../define-tool";
import { ADSB_HOSTS } from "../../../utils/adsb/reports";
import { getAirportTraffic } from "./logic";
import { getAirportTrafficInput } from "./schema";

export const getAirportTrafficTool = defineTool({
  name: "get_airport_traffic",
  description:
    "Live aircraft within a radius of an airport (default 20 NM) from community ADS-B data " +
    "(adsb.lol, then adsb.fi, then OpenSky). Each aircraft has callsign, registration, type, " +
    "position, pressure altitude, ground speed, track, vertical rate, distanceNm, " +
    "bearingFromCenterDeg and movement (on_ground, arriving, departing, other, unknown: inferred " +
    "from the report). Also counts per movement and arrivalsBySector / departuresBySector. Pairs " +
    "well with: get_runway_in_use, get_airport, get_aircraft_position.",
  input: getAirportTrafficInput,
  example: { icao: "LLBG", radiusNm: 20 },
  network: ADSB_HOSTS,
  run: (input) => getAirportTraffic(input),
});

export { getAirportTrafficInput, type GetAirportTrafficInput } from "./schema";
export type { AirportTrafficResult } from "./logic";
