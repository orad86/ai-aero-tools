// find_airways_by_waypoint: which airways pass a fix.

import { defineTool } from "../../define-tool";
import { findAirwaysByWaypoint } from "./logic";
import { findAirwaysByWaypointInput } from "./schema";

export const findAirwaysByWaypointTool = defineTool({
  name: "find_airways_by_waypoint",
  description:
    "List the airways that pass a fix or navaid, from the bundled airway graph (most complete for Europe, the " +
    "Middle East, North Africa and the US). Input: identifier (e.g. BALMA). Returns the fix position and airways[] with " +
    "airwayType, maximumAltitudeFt (highest upper limit at the fix) and fixCount. Navigation data is a " +
    "frozen snapshot: metadata.sources gives build dates. Pairs well with: get_airway, get_waypoint.",
  input: findAirwaysByWaypointInput,
  example: { identifier: "BALMA" },
  run: (input) => findAirwaysByWaypoint(input),
});

export { findAirwaysByWaypointInput, type FindAirwaysByWaypointInput } from "./schema";
export type { AirwaysByWaypointResult } from "./logic";
