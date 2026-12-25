// get_waypoint: where a waypoint, navaid or airport identifier is, or what is near a position.

import { defineTool } from "../../define-tool";
import { getWaypoint } from "./logic";
import { getWaypointInput } from "./schema";

export const getWaypointTool = defineTool({
  name: "get_waypoint",
  description:
    "Look up a waypoint, fix, navaid or airport by exact identifier, or list the points within a radius " +
    "of a position, from bundled data (waypoint database, every fix the FAA publishes, airway points, " +
    "airport database, and the Israeli CVFR reporting points when includeCvfr is set). Inputs: identifier, or latitude + longitude with radiusNm and " +
    "maxResults; optional kind and region filters. Returns waypoints[] with kind (airport, fix, ndb, " +
    "vhf_navaid, cvfr, unknown), position, region, magneticVariationDeg (WMM2025), and distanceNm / " +
    "bearingDeg from the given position; several points can share an identifier. Outside the US the " +
    "navigation data is a frozen snapshot: metadata.sources gives build dates. Pairs well with: get_navaid, find_airways_by_waypoint.",
  input: getWaypointInput,
  example: { identifier: "BALMA" },
  run: (input) => getWaypoint(input),
});

export { getWaypointInput, type GetWaypointInput, WAYPOINT_KINDS } from "./schema";
export type { WaypointOutput, WaypointResult } from "./logic";
