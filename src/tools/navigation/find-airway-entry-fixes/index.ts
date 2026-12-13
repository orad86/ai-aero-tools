// find_airway_entry_fixes: airway fixes near the destination airport where a route leaves the airways.

import { defineTool } from "../../define-tool";
import { findAirwayAccessFixes } from "../services/airway-access-fixes";
import { findAirwayEntryFixesInput } from "./schema";

export const findAirwayEntryFixesTool = defineTool({
  name: "find_airway_entry_fixes",
  description:
    "Find airway fixes near a destination airport where a route can leave the airway network, from the " +
    "bundled airway graph (most complete for Europe, the Middle East, North Africa and the US). Not published STARs: they are not in " +
    "the data. Inputs: destinationIcao; optional departureIcao (prefers fixes on its side) and " +
    "maxResults. Returns the airport and fixes[] ranked by distance and alignment, each with position, " +
    "distanceNm, bearingDeg (from the airport), magneticBearingDeg, alignmentDeflectionDeg and airways. " +
    "Navigation data is a frozen snapshot: metadata.sources gives build dates. Pairs well with: " +
    "find_enroute_route, find_airway_exit_fixes.",
  input: findAirwayEntryFixesInput,
  example: { destinationIcao: "LGAV", departureIcao: "LCLK" },
  run: (input) =>
    findAirwayAccessFixes(input.destinationIcao, input.departureIcao, input.maxResults),
});

export { findAirwayEntryFixesInput, type FindAirwayEntryFixesInput } from "./schema";
