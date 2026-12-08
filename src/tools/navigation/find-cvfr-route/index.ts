// find_cvfr_route: Israeli domestic VFR route through the published CVFR corridors.

import { defineTool } from "../../define-tool";
import { findCvfrRoute } from "./logic";
import { findCvfrRouteInput } from "./schema";

export const findCvfrRouteTool = defineTool({
  name: "find_cvfr_route",
  description:
    "Find the shortest Israeli domestic VFR route through the published CVFR corridors (IAA AIP reporting " +
    "points and VFR routes). Only for points inside the Israeli FIR (LLLL); airports join a corridor point " +
    "by a direct leg. Input: waypoints (airport ICAO codes or CVFR points such as TAVOR, in order). " +
    "Returns routeString, legs[] with via (CVFR or DCT), distanceNm (along the corridor), trueCourseDeg, " +
    "magneticCourseDeg (WMM2025), waypoints[], totalDistanceNm, isDirectFallback and notes. " +
    "Pairs well with: get_waypoint, generate_nav_log.",
  input: findCvfrRouteInput,
  example: { waypoints: ["LLHZ", "LLHA"] },
  run: (input) => findCvfrRoute(input),
});

export { findCvfrRouteInput, type FindCvfrRouteInput } from "./schema";
export type { CvfrRouteResult } from "./logic";
