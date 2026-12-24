// calculate_rvr_conversion: ICAO Doc 9365 conversion between meteorological visibility and RVR/CMV.

import { defineTool } from "../../define-tool";
import { calculateRvrConversion } from "./logic";
import { calculateRvrConversionInput } from "./schema";

export const calculateRvrConversionTool = defineTool({
  name: "calculate_rvr_conversion",
  description:
    "Convert between reported meteorological visibility and RVR by ICAO Doc 9365 (Manual of All-Weather Operations) " +
    "Appendix E, Table E-1: CMV (converted meteorological visibility, equivalent to an RVR) = visibility × 1.0, 1.5 or 2.0 " +
    "by lighting and day or night. Inputs: visibilityM and/or requiredRvrM, lighting (high_intensity, other, none), period " +
    "(day, night). Returns factor, cmvM, minimumVisibilityM (the visibility an RVR minimum needs), meetsMinimum when both " +
    "are given, isConversionPermitted with reasons (none below 800 m RVR; no lighting at night not applicable), conditions " +
    "(not for take-off, not when RVR is reported), method and notes. No network. " +
    "Pairs well with: get_metar_taf, get_sunrise_sunset.",
  input: calculateRvrConversionInput,
  example: { visibilityM: 1000, requiredRvrM: 1500, lighting: "high_intensity", period: "night" },
  run: calculateRvrConversion,
});

export { calculateRvrConversionInput, type CalculateRvrConversionInput } from "./schema";
export type { RvrConversionResult } from "./logic";
