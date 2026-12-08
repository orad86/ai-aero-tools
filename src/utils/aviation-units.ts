import type { AviationHourlyRow } from "../types";

const KMH_PER_KT = 1.852;
const METERS_PER_SM = 1609.34;
const INHG_PER_HPA = 0.0295299830714;
const IN_PER_MM = 1 / 25.4;
const FT_PER_M = 3.28084;

const toFiniteNumber = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  return null;
};

const roundTo = (v: number, decimals: number): number => {
  const p = Math.pow(10, decimals);
  return Math.round(v * p) / p;
};

export function convertOpenMeteoHourlyRowToAviation(
  row: Record<string, unknown>,
): AviationHourlyRow {
  const out: AviationHourlyRow = {
    timeUtc: String(row.timeUtc ?? row.time ?? ""),
  };

  if (row.weather_code !== undefined) out.weather_code = row.weather_code;

  const temp2m = toFiniteNumber(row.temperature_2m);
  if (temp2m !== null) out.temperature_c = roundTo(temp2m, 1);

  const ws10 = toFiniteNumber(row.wind_speed_10m);
  if (ws10 !== null) out.wind_speed_kt = roundTo(ws10 / KMH_PER_KT, 1);

  const wg10 = toFiniteNumber(row.wind_gusts_10m);
  if (wg10 !== null) out.wind_gust_kt = roundTo(wg10 / KMH_PER_KT, 1);

  const wd10 = toFiniteNumber(row.wind_direction_10m);
  if (wd10 !== null) out.wind_dir_deg = Math.round(wd10);

  const vis = toFiniteNumber(row.visibility);
  if (vis !== null) out.visibility_sm = roundTo(vis / METERS_PER_SM, 1);

  const pmsl = toFiniteNumber(row.pressure_msl);
  if (pmsl !== null) out.pressure_inhg = roundTo(pmsl * INHG_PER_HPA, 2);

  const sp = toFiniteNumber(row.surface_pressure);
  if (sp !== null) out.surface_pressure_inhg = roundTo(sp * INHG_PER_HPA, 2);

  const pr = toFiniteNumber(row.precipitation);
  if (pr !== null) out.precipitation_in = roundTo(pr * IN_PER_MM, 2);

  const fzl = toFiniteNumber(row.freezing_level_height);
  if (fzl !== null) out.freezing_level_ft = Math.round(fzl * FT_PER_M);

  const cc = toFiniteNumber(row.cloud_cover);
  if (cc !== null) out.cloud_cover_pct = roundTo(cc, 0);

  const ccl = toFiniteNumber(row.cloud_cover_low);
  if (ccl !== null) out.cloud_cover_low_pct = roundTo(ccl, 0);

  const ccm = toFiniteNumber(row.cloud_cover_mid);
  if (ccm !== null) out.cloud_cover_mid_pct = roundTo(ccm, 0);

  const cch = toFiniteNumber(row.cloud_cover_high);
  if (cch !== null) out.cloud_cover_high_pct = roundTo(cch, 0);

  const t850 = toFiniteNumber(row.temperature_850hPa);
  if (t850 !== null) out.temperature_850hPa_c = roundTo(t850, 1);

  const t700 = toFiniteNumber(row.temperature_700hPa);
  if (t700 !== null) out.temperature_700hPa_c = roundTo(t700, 1);

  const rh850 = toFiniteNumber(row.relative_humidity_850hPa);
  if (rh850 !== null) out.relative_humidity_850hPa_pct = roundTo(rh850, 0);

  const rh700 = toFiniteNumber(row.relative_humidity_700hPa);
  if (rh700 !== null) out.relative_humidity_700hPa_pct = roundTo(rh700, 0);

  const ws850 = toFiniteNumber(row.wind_speed_850hPa);
  if (ws850 !== null) out.wind_speed_850hPa_kt = roundTo(ws850 / KMH_PER_KT, 1);

  const wd850 = toFiniteNumber(row.wind_direction_850hPa);
  if (wd850 !== null) out.wind_dir_850hPa_deg = Math.round(wd850);

  const ws700 = toFiniteNumber(row.wind_speed_700hPa);
  if (ws700 !== null) out.wind_speed_700hPa_kt = roundTo(ws700 / KMH_PER_KT, 1);

  const wd700 = toFiniteNumber(row.wind_direction_700hPa);
  if (wd700 !== null) out.wind_dir_700hPa_deg = Math.round(wd700);

  return out;
}
