// find_enroute_route: IFR airway route between points, with true and magnetic courses.

import { defineTool } from "../../define-tool";
import { findEnrouteRoute } from "./logic";
import { findEnrouteRouteInput } from "./schema";

export const findEnrouteRouteTool = defineTool({
  name: "find_enroute_route",
  description:
    "Find the shortest airway route through two or more points (A* over the bundled airway graph, " +
    "most complete for Europe, the Middle East and North Africa; airways elsewhere can be missing). Airports join the nearest airway fix by a direct leg; a leg " +
    "the graph cannot connect is flown direct (isDirectFallback). No SIDs or STARs. Inputs: waypoints " +
    "(airport ICAO codes, fixes or navaids, in order); optional cruiseAltitudeFt (drops segments whose " +
    "upper limit is lower) and airwayTypes. Returns routeString (ICAO Item 15 style), legs[] with via " +
    "(airway or DCT), distanceNm, trueCourseDeg, magneticCourseDeg (WMM2025), waypoints[], " +
    "totalDistanceNm and notes. Navigation data is a frozen snapshot: metadata.sources gives build " +
    "dates. Pairs well with: find_airway_exit_fixes, find_airway_entry_fixes, generate_nav_log.",
  input: findEnrouteRouteInput,
  example: { waypoints: ["LCLK", "LGAV"], cruiseAltitudeFt: 35_000 },
  run: (input) => findEnrouteRoute(input),
});

export { findEnrouteRouteInput, type FindEnrouteRouteInput, AIRWAY_TYPES } from "./schema";
export type { EnrouteRouteResult } from "./logic";
