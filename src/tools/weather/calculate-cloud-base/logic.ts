import type { CalculateCloudBaseInput } from "./schema";

/**
 * Temperature–dew point convergence rate of a rising unsaturated parcel: 2.5 °C (4.4 °F) per
 * 1,000 ft, i.e. 400 ft per °C of surface spread. FAA Pilot's Handbook of Aeronautical Knowledge
 * (FAA-H-8083-25), chapter "Weather Theory": estimating the base of cumuliform clouds.
 */
export const FT_PER_DEGREE_SPREAD_C = 1000 / 2.5;

export const CLOUD_BASE_METHOD =
  "Surface temperature–dew point spread × 400 ft/°C (2.5 °C per 1,000 ft, FAA-H-8083-25 Weather Theory)";

export interface CloudBaseResult {
  spreadC: number;
  /** Estimated base of convective (cumuliform) cloud above the station, feet. */
  cloudBaseFtAgl: number;
  /** cloudBaseFtAgl plus fieldElevationFt; null without fieldElevationFt. */
  cloudBaseFtMsl: number | null;
  method: string;
  notes: string[];
}

const roundTo10 = (value: number) => Math.round(value / 10) * 10;

/** Estimated convective cloud base from the surface temperature–dew point spread. */
export function calculateCloudBase(input: CalculateCloudBaseInput): CloudBaseResult {
  const spreadC = Math.round((input.temperatureC - input.dewpointC) * 10) / 10;
  const cloudBaseFtAgl = roundTo10(spreadC * FT_PER_DEGREE_SPREAD_C);
  const notes = [
    "Estimate for cumuliform cloud formed by surface heating in a well-mixed layer; it does not predict stratus, frontal or layered cloud. Use reported cloud bases when available.",
  ];
  if (spreadC <= 1)
    notes.push(
      "Spread of 1 °C or less: the air near the surface is close to saturation (fog or very low cloud possible).",
    );
  return {
    spreadC,
    cloudBaseFtAgl,
    cloudBaseFtMsl:
      input.fieldElevationFt === undefined
        ? null
        : roundTo10(cloudBaseFtAgl + input.fieldElevationFt),
    method: CLOUD_BASE_METHOD,
    notes,
  };
}
