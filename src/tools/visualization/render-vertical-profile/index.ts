// render_vertical_profile: the side view of a planned flight (SVG and an HTML page).

import { defineTool } from "../../define-tool";
import { renderVerticalProfile } from "./logic";
import { renderVerticalProfileInput } from "./schema";

export const renderVerticalProfileTool = defineTool({
  name: "render_vertical_profile",
  description:
    "Draw the side view of a flight: the planned profile (profilePoints: distanceNm, altitudeFt, " +
    "identifier) over optional terrain (distanceNm, elevationFt), weatherZones, airspaceZones " +
    "(distance and floorFt/ceilingFt bands) and winds (WMO barbs). The scales fit everything given, " +
    "below sea level included. Returns svg, html (a page with the chart), totalDistanceNm, " +
    "maxAltitudeFt, terrainClearance (minimumFt, atDistanceNm; null without terrain) and notes. " +
    "Pairs well with: generate_nav_log, calculate_minimum_safe_altitude, get_winds_aloft.",
  input: renderVerticalProfileInput,
  example: {
    profilePoints: [
      { distanceNm: 0, altitudeFt: 135, identifier: "LLBG" },
      { distanceNm: 12, altitudeFt: 4500, identifier: "TOC" },
      { distanceNm: 40, altitudeFt: 4500, identifier: "TOD" },
      { distanceNm: 52, altitudeFt: 33, identifier: "LLHA" },
    ],
    terrain: [
      { distanceNm: 0, elevationFt: 135 },
      { distanceNm: 30, elevationFt: 1700 },
      { distanceNm: 52, elevationFt: 33 },
    ],
    winds: [{ distanceNm: 26, altitudeFt: 4500, directionDeg: 270, speedKt: 25 }],
  },
  run: (input) => renderVerticalProfile(input),
});

export { renderVerticalProfileInput, type RenderVerticalProfileInput } from "./schema";
export type { VerticalProfileResult } from "./logic";
export type { TerrainClearance } from "./clearance";
