// find_airway_exit_fixes: airway fixes near the departure airport where a route can join the airways.

import { defineTool } from "../../define-tool";
import { findAirwayAccessFixes } from "../services/airway-access-fixes";
import { findAirwayExitFixesInput } from "./schema";

export const findAirwayExitFixesTool = defineTool({
  name: "find_airway_exit_fixes",
  description:
    "Find airway fixes near a departure airport where a route can join the airway network, from the " +
    "bundled airway graph (most complete for Europe, the Middle East, North Africa and the US). Not published SIDs: they are not in " +
    "the data. Inputs: departureIcao; optional destinationIcao (prefers fixes on its side) and " +
    "maxResults. Returns the airport and fixes[] ranked by distance and alignment, each with position, " +
    "distanceNm, bearingDeg, magneticBearingDeg, alignmentDeflectionDeg and airways. Navigation data is " +
    "a frozen snapshot: metadata.sources gives build dates. Pairs well with: find_enroute_route, " +
    "find_airway_entry_fixes.",
  input: findAirwayExitFixesInput,
  example: { departureIcao: "LCLK", destinationIcao: "LGAV" },
  run: (input) =>
    findAirwayAccessFixes(input.departureIcao, input.destinationIcao, input.maxResults),
});

export { findAirwayExitFixesInput, type FindAirwayExitFixesInput } from "./schema";
export type { AccessFix, AccessFixResult } from "../services/airway-access-fixes";
