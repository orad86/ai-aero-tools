// detect_icing_risk: rule-of-thumb airframe icing assessment from clouds, temperatures and reports.

import { defineTool } from "../../define-tool";
import { detectIcingRisk } from "./logic";
import { detectIcingRiskInput } from "./schema";

export const detectIcingRiskTool = defineTool({
  name: "detect_icing_risk",
  description:
    "Rule-of-thumb airframe icing assessment: grades each cloud layer in the 0 to -40 °C band by temperature, cloud type " +
    "and precipitation, adds icing PIREPs, and compares the worst icing with the aircraft's ice protection. " +
    "Inputs: freezingLevelFt, cloudLayers (baseFt, topFt MSL, coverage, cloudType), optional temperatureProfile, " +
    "precipitationType, iceProtection (none/partial/fiki), cruiseAltitudeFt, pireps, airmets. " +
    "Returns overallRisk, icingLayers (intensity, iceType, reason), isAircraftCapable, exitAltitudes, warnings. " +
    "Planning aid, not a forecast. Pairs well with: get_winds_aloft, get_metar_taf.",
  input: detectIcingRiskInput,
  example: {
    freezingLevelFt: 6000,
    cloudLayers: [{ baseFt: 5000, topFt: 11000, coverage: "bkn" }],
    iceProtection: "none",
    cruiseAltitudeFt: 9000,
  },
  run: detectIcingRisk,
});

export { detectIcingRiskInput } from "./schema";
export type { DetectIcingRiskInput, CloudLayer, IcingIntensity } from "./schema";
export type { IcingRiskResult } from "./logic";
export type { IcingLayer } from "./layers";
