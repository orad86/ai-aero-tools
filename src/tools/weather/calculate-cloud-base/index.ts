// calculate_cloud_base: convective cloud base from the surface temperature–dew point spread.

import { defineTool } from "../../define-tool";
import { calculateCloudBase } from "./logic";
import { calculateCloudBaseInput } from "./schema";

export const calculateCloudBaseTool = defineTool({
  name: "calculate_cloud_base",
  description:
    "Estimate the base of convective (cumuliform) cloud from the surface temperature–dew point spread: " +
    "400 ft per °C (FAA Pilot's Handbook of Aeronautical Knowledge). Inputs: temperatureC, dewpointC, optional " +
    "fieldElevationFt. Returns spreadC, cloudBaseFtAgl, cloudBaseFtMsl, method and notes on its limits. No network. " +
    "Pairs well with: get_metar_taf.",
  input: calculateCloudBaseInput,
  example: { temperatureC: 24, dewpointC: 14, fieldElevationFt: 135 },
  run: (input) => calculateCloudBase(input),
});

export { calculateCloudBaseInput, type CalculateCloudBaseInput } from "./schema";
export type { CloudBaseResult } from "./logic";
