// calculate_minimum_safe_altitude: terrain clearance altitude around a point.

import { defineTool } from "../../define-tool";
import { calculateMinimumSafeAltitude } from "./logic";
import { calculateMinimumSafeAltitudeInput } from "./schema";
import { TERRAIN_HOSTS } from "./terrain";

export const calculateMinimumSafeAltitudeTool = defineTool({
  name: "calculate_minimum_safe_altitude",
  description:
    "Calculate a terrain clearance altitude around a point: the highest terrain within radiusNm (read " +
    "from open elevation tiles: SRTM and other public DEMs) plus clearanceFt (1000, or 2000 in " +
    "mountainous areas), rounded up to 100 ft. Terrain only, no obstacles; not a published MSA. Inputs: " +
    "latitude, longitude, optional radiusNm (default 25) and clearanceFt. Returns highestTerrainFt, " +
    "highestPoint (position, distanceNm, bearingDeg), minimumSafeAltitudeFt, gridResolutionM, notes and " +
    "attribution. Pairs well with: get_waypoint, render_vertical_profile.",
  input: calculateMinimumSafeAltitudeInput,
  example: { latitude: 32.81, longitude: 35.04, radiusNm: 25 },
  network: TERRAIN_HOSTS,
  run: (input) => calculateMinimumSafeAltitude(input),
});

export {
  calculateMinimumSafeAltitudeInput,
  type CalculateMinimumSafeAltitudeInput,
} from "./schema";
export type { MinimumSafeAltitudeResult } from "./logic";
