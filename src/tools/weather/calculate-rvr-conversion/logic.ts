// Meteorological visibility ↔ RVR/CMV, ICAO Doc 9365 Manual of All-Weather Operations (third
// edition, 2013), Appendix E. docs/rvr-conversion.md explains every step.

import type { CalculateRvrConversionInput, LightPeriod, RunwayLighting } from "./schema";

/**
 * Doc 9365 Appendix E, Table E-1: "RVR/CMV = reported meteorological visibility multiplied by" this
 * factor. null: "Not applicable" (no lighting at night).
 */
export const CONVERSION_FACTORS: Record<RunwayLighting, Record<LightPeriod, number | null>> = {
  high_intensity: { day: 1.5, night: 2.0 },
  other: { day: 1.0, night: 1.5 },
  none: { day: 1.0, night: null },
};

/** Doc 9365 Appendix E, 4: no conversion "for calculating any other required RVR minimum less than 800 m". */
export const MIN_CONVERTIBLE_RVR_M = 800;

export const RVR_CONVERSION_METHOD =
  "ICAO Doc 9365 (Manual of All-Weather Operations, 3rd ed. 2013), Appendix E, Table E-1: RVR/CMV = reported " +
  "meteorological visibility × factor (high intensity approach and runway lighting 1.5 day / 2.0 night; other lighting " +
  "1.0 / 1.5; no lighting 1.0 / not applicable); not for take-off, for a required RVR below 800 m, or when RVR is reported (App E, 4)";

/** Doc 9365 Appendix E, 4 and its Note: when a conversion may not be used, whatever the numbers. */
export const CONVERSION_CONDITIONS = [
  "Not for take-off (Doc 9365 App E, 4).",
  "Not when RVR is reported for the runway: use the reported RVR. An RVR reported as above the maximum the aerodrome assesses (e.g. 'RVR more than 1500 m') is not a reported value for this purpose (App E, 4 and Note).",
  `Not for any required RVR minimum below ${String(MIN_CONVERTIBLE_RVR_M)} m (App E, 4).`,
];

const DAY_NIGHT_NOTE =
  "Doc 9365 does not define day and night. ICAO Annexes 2 and 6 define night as the hours between the end of evening civil twilight and the beginning of morning civil twilight, or another period the appropriate authority prescribes.";

export interface RvrConversionResult {
  lighting: RunwayLighting;
  period: LightPeriod;
  /** Table E-1 factor; null when the table has none (no lighting at night). */
  factor: number | null;
  visibilityM: number | null;
  /** Converted meteorological visibility: visibilityM × factor, metres. */
  cmvM: number | null;
  requiredRvrM: number | null;
  /** Least reported visibility whose CMV reaches requiredRvrM: requiredRvrM ÷ factor, rounded up to 1 m. */
  minimumVisibilityM: number | null;
  /** cmvM ≥ requiredRvrM; null unless both are given and the conversion is permitted. */
  meetsMinimum: boolean | null;
  isConversionPermitted: boolean;
  /** Why the conversion is not permitted; empty when it is. */
  reasons: string[];
  /** Conditions of Doc 9365 App E, 4 that the tool cannot see from its inputs. */
  conditions: string[];
  method: string;
  notes: string[];
}

function refusalReasons(input: CalculateRvrConversionInput, factor: number | null): string[] {
  const reasons: string[] = [];
  if (factor === null)
    reasons.push(
      "Table E-1 gives no conversion for a runway without lighting at night (not applicable).",
    );
  if (input.requiredRvrM !== undefined && input.requiredRvrM < MIN_CONVERTIBLE_RVR_M)
    reasons.push(
      `The required RVR ${String(input.requiredRvrM)} m is below ${String(MIN_CONVERTIBLE_RVR_M)} m: a converted visibility may not be used for it (App E, 4); reported RVR is needed.`,
    );
  return reasons;
}

function resultNotes(cmvM: number | null): string[] {
  const notes = [
    "CMV is a value equivalent to an RVR derived from the reported meteorological visibility (Doc 9365 definition); it is not a measured RVR.",
    DAY_NIGHT_NOTE,
  ];
  if (cmvM !== null && cmvM < MIN_CONVERTIBLE_RVR_M)
    notes.push(
      `The CMV is below ${String(MIN_CONVERTIBLE_RVR_M)} m: it can only be compared with a minimum below ${String(MIN_CONVERTIBLE_RVR_M)} m, for which conversion is not permitted.`,
    );
  return notes;
}

/** CMV = reported visibility × factor (Table E-1), to the metre. */
const cmvOf = (visibilityM: number | undefined, factor: number | null) =>
  factor === null || visibilityM === undefined ? null : Math.round(visibilityM * factor);

/** Least visibility whose CMV reaches the RVR minimum: RVR ÷ factor, rounded up to the metre. */
const minimumVisibilityOf = (requiredRvrM: number | undefined, factor: number | null) =>
  factor === null || requiredRvrM === undefined ? null : Math.ceil(requiredRvrM / factor);

/** Converts reported visibility to CMV and/or an RVR minimum to the visibility it needs (Doc 9365 App E). */
export function calculateRvrConversion(input: CalculateRvrConversionInput): RvrConversionResult {
  const factor = CONVERSION_FACTORS[input.lighting][input.period];
  const reasons = refusalReasons(input, factor);
  const isConversionPermitted = reasons.length === 0;
  const cmvM = cmvOf(input.visibilityM, factor);
  const requiredRvrM = input.requiredRvrM ?? null;
  const meetsMinimum =
    isConversionPermitted && cmvM !== null && requiredRvrM !== null ? cmvM >= requiredRvrM : null;
  return {
    lighting: input.lighting,
    period: input.period,
    factor,
    visibilityM: input.visibilityM ?? null,
    cmvM,
    requiredRvrM,
    minimumVisibilityM: isConversionPermitted
      ? minimumVisibilityOf(input.requiredRvrM, factor)
      : null,
    meetsMinimum,
    isConversionPermitted,
    reasons,
    conditions: CONVERSION_CONDITIONS,
    method: RVR_CONVERSION_METHOD,
    notes: resultNotes(cmvM),
  };
}
