// find_enroute_route: IFR airway route between points, with true and magnetic courses.

import { defineTool } from "../../define-tool";
import { findEnrouteRoute } from "./logic";
import { findEnrouteRouteInput } from "./schema";

export const findEnrouteRouteTool = defineTool({
  name: "find_enroute_route",
  description:
    "Find the shortest airway route through two or more points (A* over the bundled airway graph, " +
    "most complete for Europe, the Middle East, North Africa, Asia and the US with the North American " +
    "Routes; Canada's domestic airways and others can be missing, " +
    "and a note says when a route is much longer than the great circle). Airports join a nearby " +
    "airway fix by a direct leg. Where no airway connects the two sides (an ocean), each side is flown " +
    "on airways and the gap direct (isDirectFallback); oceanic tracks are given as waypoints (NAT " +
    "entry points by name, track points as coordinates such as 54N020W; a leg to or from a " +
    "coordinate point is flown direct). UK and Irish free-route airspace is flown DCT between " +
    "published FRA points (no RAD check: a note says so). No SIDs or STARs. Inputs: " +
    "waypoints (airport ICAO codes, fixes, navaids or coordinates, in order); optional " +
    "cruiseAltitudeFt or cruiseLevel (F350, or China metric S1130; drops segments whose upper limit " +
    "is lower or, in the US, whose minimum enroute altitude is higher), airwayTypes, and avoidCountries (ISO alpha-2 codes such as RU: their land plus " +
    "avoidBufferNm, default 12; countries, not FIRs; no closure is assumed, so check EASA CZIBs and " +
    "FAA NOTAMs/SFARs). Returns routeString (ICAO Item 15 style), legs[] with via (airway or DCT), " +
    "distanceNm, trueCourseDeg, magneticCourseDeg (WMM2025), waypoints[], totalDistanceNm, " +
    "countriesCrossed[] (each country overflown with its entry point and distance) and notes. Navigation data is a frozen snapshot: metadata.sources gives build " +
    "dates. Pairs well with: find_airway_exit_fixes, find_airway_entry_fixes, generate_nav_log.",
  input: findEnrouteRouteInput,
  example: { waypoints: ["LCLK", "LGAV"], cruiseAltitudeFt: 35_000 },
  run: (input) => findEnrouteRoute(input),
});

export { findEnrouteRouteInput, type FindEnrouteRouteInput, AIRWAY_TYPES } from "./schema";
export type { EnrouteRouteResult } from "./logic";
