// calculate_cold_temperature_correction: ICAO PANS-OPS correction of minimum altitudes for low temperature.

import { defineTool } from "../../define-tool";
import { calculateColdTemperatureCorrection } from "./logic";
import { calculateColdTemperatureCorrectionInput } from "./schema";

export const calculateColdTemperatureCorrectionTool = defineTool({
  name: "calculate_cold_temperature_correction",
  description:
    "Correct published minimum altitudes for low temperature with the ICAO PANS-OPS equation behind its cold temperature " +
    "table (Doc 8168 Vol III 4.3.3, Table 2-4-1). Inputs: aerodromeTemperatureC (at the altimeter setting source), " +
    "aerodromeElevationFt, altitudes (published minimums, feet MSL, each with an optional label such as FAF or MDA). " +
    "Returns isaTemperatureC, isaDeviationC, isCorrectionRequired, altitudes (heightAboveAerodromeFt, correctionFt rounded up " +
    "to the next 10 ft, correctedAltitudeFt), method and notes. No correction at or above ISA. No network. " +
    "Pairs well with: get_metar_taf, get_airport.",
  input: calculateColdTemperatureCorrectionInput,
  example: {
    aerodromeTemperatureC: -20,
    aerodromeElevationFt: 2000,
    altitudes: [
      { label: "IF", altitudeFt: 5000 },
      { label: "FAF", altitudeFt: 3500 },
      { label: "MDA", altitudeFt: 2460 },
      { label: "Missed approach", altitudeFt: 6000 },
    ],
  },
  run: calculateColdTemperatureCorrection,
});

export {
  calculateColdTemperatureCorrectionInput,
  type CalculateColdTemperatureCorrectionInput,
} from "./schema";
export type { ColdTemperatureCorrectionResult, CorrectedAltitude } from "./logic";
