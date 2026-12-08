// get_aircraft_position: live position of one aircraft from ADS-B / MLAT networks.

import { defineTool } from "../../define-tool";
import { getAircraftPosition } from "./logic";
import { getAircraftPositionInput } from "./schema";
import { POSITION_HOSTS } from "./sources";

export const getAircraftPositionTool = defineTool({
  name: "get_aircraft_position",
  description:
    "Live position and state of one aircraft from community ADS-B / MLAT networks (adsb.lol, adsb.fi; " +
    "OpenSky for icao24). Inputs: exactly one of callsign (e.g. ELY5427), registration (e.g. 4X-EKA) or " +
    "icao24 (Mode S hex). Returns latitude, longitude, baroAltitudeFt, geoAltitudeFt, isOnGround, " +
    "groundSpeedKt, trackDeg, verticalRateFpm, squawk, aircraftType, registration, positionAgeSec and source. " +
    "Fails with a clear message when the aircraft is not being received. " +
    "Pairs well with: get_airport, get_metar_taf, get_airport_traffic.",
  input: getAircraftPositionInput,
  example: { callsign: "ELY5427" },
  network: POSITION_HOSTS,
  run: (input) => getAircraftPosition(input),
});

export { getAircraftPositionInput, type GetAircraftPositionInput } from "./schema";
export type { AircraftPositionResult } from "./logic";
export type { AircraftPosition, PositionSource } from "./sources";
