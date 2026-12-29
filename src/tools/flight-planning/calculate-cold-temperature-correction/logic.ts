// Cold temperature altimeter correction, ICAO Doc 8168 (PANS-OPS) Volume III, Section 2,
// Chapter 4, 4.3 (first edition, 2018). docs/cold-temperature-correction.md explains every step.

import type { CalculateColdTemperatureCorrectionInput, MinimumAltitude } from "./schema";

/** Standard temperature lapse rate L0 in feet, as PANS-OPS Vol III 4.3.3 states it: 0.00198 °C per ft. */
export const LAPSE_RATE_C_PER_FT = 0.00198;

/** ISA sea-level temperature, °C. The 4.3.3 equation is written with 15 and 273. */
const ISA_SEA_LEVEL_C = 15;
const KELVIN_OFFSET = 273;

/** PANS-OPS Vol III 4.3.3: the equation is within 5 % up to these limits. */
export const MAX_ACCURATE_SOURCE_ELEVATION_FT = 10_000;
export const MAX_ACCURATE_HEIGHT_FT = 5000;

/** PANS-OPS Vol III 4.3.2, Note 1: corrections are rounded up to the next 10 ft. */
const ROUNDING_STEP_FT = 10;

export const COLD_TEMPERATURE_METHOD =
  "ICAO Doc 8168 (PANS-OPS) Vol III, 2-4-3, 4.3.3: Correction = H × (15 − t0) / (273 + t0 − 0.5 × L0 × (H + Hss)), " +
  "t0 = aerodrome temperature + L0 × aerodrome elevation, L0 = 0.00198 °C/ft; the equation behind Table 2-4-1, " +
  "rounded up to the next 10 ft (4.3.2 Note 1)";

export interface CorrectedAltitude {
  label: string | null;
  altitudeFt: number;
  /** H: height above the altimeter setting source, feet. */
  heightAboveAerodromeFt: number;
  correctionFt: number;
  correctedAltitudeFt: number;
}

export interface ColdTemperatureCorrectionResult {
  aerodromeTemperatureC: number;
  aerodromeElevationFt: number;
  /** ISA temperature at the aerodrome elevation, °C. */
  isaTemperatureC: number;
  /** Aerodrome temperature minus ISA, °C; negative when colder than standard. */
  isaDeviationC: number;
  /** True when at least one altitude needs a correction. */
  isCorrectionRequired: boolean;
  altitudes: CorrectedAltitude[];
  method: string;
  notes: string[];
}

const roundTo = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/** Rounds up to the next 10 ft; the epsilon keeps an exact multiple (e.g. 190.0000001) from going up a step. */
const roundUpToStep = (valueFt: number) =>
  valueFt <= 0 ? 0 : Math.ceil(valueFt / ROUNDING_STEP_FT - 1e-9) * ROUNDING_STEP_FT;

/**
 * Exact (unrounded) temperature correction of PANS-OPS Vol III 4.3.3, feet.
 * `heightFt` is H, the height above the altimeter setting source; `sourceElevationFt` is both Hss and
 * the elevation of the temperature reporting point (the aerodrome, normally). Zero when the
 * aerodrome is at or warmer than ISA or the height is not above the source: PANS-OPS corrects for
 * cold only and never lowers a minimum altitude.
 */
export function coldTemperatureCorrectionFt(
  heightFt: number,
  aerodromeTemperatureC: number,
  sourceElevationFt: number,
): number {
  const seaLevelTemperatureC = aerodromeTemperatureC + LAPSE_RATE_C_PER_FT * sourceElevationFt; // t0
  const coldnessC = ISA_SEA_LEVEL_C - seaLevelTemperatureC; // 15 − t0, the ISA deviation with its sign flipped
  if (coldnessC <= 0 || heightFt <= 0) return 0;
  const meanTemperatureK =
    KELVIN_OFFSET +
    seaLevelTemperatureC -
    0.5 * LAPSE_RATE_C_PER_FT * (heightFt + sourceElevationFt);
  return (heightFt * coldnessC) / meanTemperatureK;
}

function correctAltitude(
  entry: MinimumAltitude,
  aerodromeTemperatureC: number,
  aerodromeElevationFt: number,
): CorrectedAltitude {
  const heightAboveAerodromeFt = roundTo(entry.altitudeFt - aerodromeElevationFt, 0);
  const exactFt = coldTemperatureCorrectionFt(
    heightAboveAerodromeFt,
    aerodromeTemperatureC,
    aerodromeElevationFt,
  );
  const correctionFt = roundUpToStep(exactFt);
  return {
    label: entry.label ?? null,
    altitudeFt: entry.altitudeFt,
    heightAboveAerodromeFt,
    correctionFt,
    correctedAltitudeFt: roundTo(entry.altitudeFt + correctionFt, 0),
  };
}

const labelOf = (entry: CorrectedAltitude) => entry.label ?? `${String(entry.altitudeFt)} ft`;

function accuracyNotes(
  input: CalculateColdTemperatureCorrectionInput,
  altitudes: CorrectedAltitude[],
): string[] {
  const notes: string[] = [];
  if (input.aerodromeElevationFt > MAX_ACCURATE_SOURCE_ELEVATION_FT)
    notes.push(
      `The altimeter setting source is above ${String(MAX_ACCURATE_SOURCE_ELEVATION_FT)} ft: outside the range where PANS-OPS states the equation is within 5 % (Vol III 4.3.3).`,
    );
  const high = altitudes.filter((entry) => entry.heightAboveAerodromeFt > MAX_ACCURATE_HEIGHT_FT);
  if (high.length > 0)
    notes.push(
      `More than ${String(MAX_ACCURATE_HEIGHT_FT)} ft above the setting source (${high.map(labelOf).join(", ")}): outside the 5 % accuracy range of Vol III 4.3.3; the linear approximation is a satisfactory estimate up to 12,000 ft (4.3.5).`,
    );
  const below = altitudes.filter((entry) => entry.heightAboveAerodromeFt <= 0);
  if (below.length > 0)
    notes.push(`Not above the setting source, so not corrected: ${below.map(labelOf).join(", ")}.`);
  return notes;
}

function operationalNotes(isCorrectionRequired: boolean, isaDeviationC: number): string[] {
  if (!isCorrectionRequired)
    return [
      `Aerodrome temperature is ISA${isaDeviationC >= 0 ? "+" : ""}${String(isaDeviationC)} °C: PANS-OPS corrects for cold only, so no minimum altitude changes (Vol III 4.3.1).`,
    ];
  return [
    "Correct all published minimum altitudes/heights: initial and intermediate segments, DA/H or MDA/H, and missed approach altitudes (Vol I, Part II, 1.7.1). The altimeter stays on the QNH given; the altitudes are raised.",
    "It is appropriate to apply a correction when it exceeds 20 % of the minimum obstacle clearance (MOC) of that segment (Vol III 4.3.6).",
    "Baro-VNAV: the final approach path is protected only down to the minimum temperature on the chart; below it LNAV/VNAV needs approved automatic cold temperature compensation, and LNAV may still be flown with the corrections applied (Vol I, Part II, 5.4.3.7).",
    "If ATC assigns an altitude that is unacceptable because of the low temperature, request a higher one; while vectoring, the controller accounts for the cold temperature (Vol III 4.1.4 and Chapter 4 Note).",
  ];
}

/** Corrects each published minimum altitude for the aerodrome temperature (PANS-OPS Vol III 4.3.3). */
export function calculateColdTemperatureCorrection(
  input: CalculateColdTemperatureCorrectionInput,
): ColdTemperatureCorrectionResult {
  const { aerodromeTemperatureC, aerodromeElevationFt } = input;
  const isaTemperatureC = roundTo(ISA_SEA_LEVEL_C - LAPSE_RATE_C_PER_FT * aerodromeElevationFt, 1);
  const isaDeviationC = roundTo(aerodromeTemperatureC - isaTemperatureC, 1);
  const altitudes = input.altitudes.map((entry) =>
    correctAltitude(entry, aerodromeTemperatureC, aerodromeElevationFt),
  );
  const isCorrectionRequired = altitudes.some((entry) => entry.correctionFt > 0);
  return {
    aerodromeTemperatureC,
    aerodromeElevationFt,
    isaTemperatureC,
    isaDeviationC,
    isCorrectionRequired,
    altitudes,
    method: COLD_TEMPERATURE_METHOD,
    notes: [
      ...operationalNotes(isCorrectionRequired, isaDeviationC),
      ...accuracyNotes(input, altitudes),
    ],
  };
}
