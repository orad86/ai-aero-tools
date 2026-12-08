// detect_overwater_segments: where a route crosses open water, from bundled coastlines.

import { loadLandMask } from "../../../utils/land-mask";
import { defineTool } from "../../define-tool";
import { detectOverwaterSegments } from "./logic";
import { detectOverwaterSegmentsInput } from "./schema";

export const detectOverwaterSegmentsTool = defineTool({
  name: "detect_overwater_segments",
  description:
    "Finds where a route crosses open water, using bundled Natural Earth coastlines (~1 km accuracy, no network). " +
    "Inputs: routePoints, optional minWaterDistanceNm (shortest crossing to report, default 50). " +
    "Returns segments (start, end, distanceNm, waterBody, maxDistanceFromLandNm), totalOverwaterDistanceNm, " +
    "percentOverwater, and simplified requiresLifeRaftCheck / requiresEtopsCheck flags. Planning aid, not a regulatory determination. " +
    "Pairs well with: calculate_pet, calculate_pnr.",
  input: detectOverwaterSegmentsInput,
  example: {
    routePoints: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 34.875, longitude: 33.6249, identifier: "LCLK" },
    ],
  },
  run: async (input) => {
    await loadLandMask();
    return detectOverwaterSegments(input);
  },
});

export { detectOverwaterSegmentsInput } from "./schema";
export type { DetectOverwaterSegmentsInput } from "./schema";
export type { OverwaterResult, OverwaterSegment } from "./logic";
