export type HazardSource = "metar" | "taf" | "sigmet" | "pirep";

export interface WeatherHazard {
  /** e.g. thunderstorm, freezing_precipitation, ifr_conditions, wind_shear, sigmet, pirep_turbulence. */
  type: string;
  source: HazardSource;
  description: string;
  /** As reported: e.g. "+" / "-" / "VC" for weather, LIFR / IFR, SEV, MOD-SEV; null when not given. */
  intensity: string | null;
  /** Observation time, or start of validity. */
  timeUtc: string | null;
  validToUtc: string | null;
  distanceNm: number | null;
  baseFt: number | null;
  topFt: number | null;
  raw: string | null;
}

export const hazard = (
  fields: Pick<WeatherHazard, "type" | "source" | "description"> & Partial<WeatherHazard>,
): WeatherHazard => ({
  intensity: null,
  timeUtc: null,
  validToUtc: null,
  distanceNm: null,
  baseFt: null,
  topFt: null,
  raw: null,
  ...fields,
});
