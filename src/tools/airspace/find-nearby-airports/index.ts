// find_nearby_airports: airports around an airport or a point, nearest first.

import { defineTool } from "../../define-tool";
import { findNearbyAirports } from "./logic";
import { findNearbyAirportsInput } from "./schema";

export const findNearbyAirportsTool = defineTool({
  name: "find_nearby_airports",
  description:
    "Find airports within a radius of an airport (icao) or a point (latitude + longitude), from the " +
    "bundled OurAirports data, with no network. Optional radiusNm (default 50), maxResults, minType, " +
    "minRunwayLengthFt (longest open runway) and requireScheduledService. Returns airports[] nearest first with " +
    "type, position, distanceNm, trueBearingDeg, magneticBearingDeg and longestRunwayFt, plus totalFound. " +
    "Useful for alternates, en-route alternates and diversions. " +
    "Pairs well with: get_airport, get_metar_taf, compare_diversions.",
  input: findNearbyAirportsInput,
  example: { icao: "LLBG", radiusNm: 60, minType: "medium_airport" },
  run: (input) => findNearbyAirports(input),
});

export { findNearbyAirportsInput, type FindNearbyAirportsInput } from "./schema";
export type { NearbyAirport, NearbyAirportsResult } from "./logic";
