// check_precipitation: radar echoes around a point, from RainViewer's composite.

import { defineTool } from "../../define-tool";
import { checkPrecipitation } from "./logic";
import { RAINVIEWER_HOSTS } from "./rainviewer";
import { checkPrecipitationInput } from "./schema";

export const checkPrecipitationTool = defineTool({
  name: "check_precipitation",
  description:
    "Checks the latest weather radar composite (RainViewer) for precipitation within a radius of a point. " +
    "Inputs: latitude, longitude, radiusNm (1-100, default 25). Returns radarCoveragePct (0 = no radar, not 'dry'), " +
    "hasPrecipitation, precipitationPct, intensityPct in the ATC terms light / moderate / heavy / extreme " +
    "(<30, 30-40, >40-50, >50 dBZ), snowPct, maxReflectivityDbz, the distance and bearing of the nearest precipitation " +
    "and of the nearest heavy precipitation, and frameTimeUtc. Weather data by RainViewer; personal and educational use. " +
    "Pairs well with: find_weather_deviation, get_metar_taf.",
  input: checkPrecipitationInput,
  example: { latitude: 32.0114, longitude: 34.8867, radiusNm: 25 },
  network: RAINVIEWER_HOSTS,
  run: (input) => checkPrecipitation(input),
});

export { checkPrecipitationInput, type CheckPrecipitationInput } from "./schema";
export type { EchoLocation, PrecipitationResult } from "./logic";
export type { EchoIntensity } from "./classify";
