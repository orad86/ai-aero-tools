// get_airway: an airway's fixes, segment distances and upper limits.

import { defineTool } from "../../define-tool";
import { getAirway } from "./logic";
import { getAirwayInput } from "./schema";

export const getAirwayTool = defineTool({
  name: "get_airway",
  description:
    "Get an airway's fixes in order from the bundled airway graph (most complete for Europe, the Middle East, North Africa and the US). " +
    "Inputs: identifier (e.g. UL53); optional throughFix to check the airway passes a fix. Returns " +
    "airwayType, fixCount and sections[] of fixes with position, distanceFromPreviousNm and " +
    "maximumAltitudeFt (upper limit; lower limits are not in the data). Navigation data is a frozen " +
    "snapshot: metadata.sources gives build dates. Pairs well with: find_airways_by_waypoint, find_enroute_route.",
  input: getAirwayInput,
  example: { identifier: "UL53" },
  run: (input) => getAirway(input),
});

export { getAirwayInput, type GetAirwayInput } from "./schema";
export type { AirwayResult } from "./logic";
