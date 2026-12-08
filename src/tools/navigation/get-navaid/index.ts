// get_navaid: where a VOR, DME, TACAN or NDB is.

import { defineTool } from "../../define-tool";
import { getNavaid } from "./logic";
import { getNavaidInput } from "./schema";

export const getNavaidTool = defineTool({
  name: "get_navaid",
  description:
    "Look up a radio navigation aid by identifier in the bundled waypoint database. Inputs: identifier; " +
    "optional kind (ndb or vhf_navaid), region, and latitude + longitude to rank same-named navaids by " +
    "distance. Returns navaids[] with kind, position, region and magneticVariationDeg (WMM2025). No " +
    "frequencies: the data does not have them. Navigation data is a frozen snapshot: metadata.sources " +
    "gives build dates. Pairs well with: get_waypoint, find_airways_by_waypoint.",
  input: getNavaidInput,
  example: { identifier: "BGN" },
  run: (input) => getNavaid(input),
});

export { getNavaidInput, type GetNavaidInput } from "./schema";
export type { NavaidOutput, NavaidResult } from "./logic";
