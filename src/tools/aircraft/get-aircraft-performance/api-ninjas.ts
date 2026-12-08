// API Ninjas aircraft endpoint (https://api-ninjas.com/api/aircraft): cruise speed, range, ceiling,
// field lengths and weights. Optional: used only when API_NINJAS_KEY is set.

import { z } from "zod";

import { USER_AGENT } from "../../../utils/user-agent";

const TIMEOUT_MS = 10_000;

/** API Ninjas sends numbers as strings ("529"); empty or non-numeric values become null. */
const looseNumber = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((value) => {
    if (value === null || value === undefined || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  });

const ninjasAircraft = z.object({
  manufacturer: z.string(),
  model: z.string(),
  engine_type: z.string().nullish(),
  max_speed_knots: looseNumber,
  cruise_speed_knots: looseNumber,
  ceiling_ft: looseNumber,
  takeoff_ground_run_ft: looseNumber,
  landing_ground_roll_ft: looseNumber,
  gross_weight_lbs: looseNumber,
  empty_weight_lbs: looseNumber,
  range_nautical_miles: looseNumber,
  length_ft: looseNumber,
  height_ft: looseNumber,
  wing_span_ft: looseNumber,
});

export type NinjasAircraft = z.infer<typeof ninjasAircraft>;

export interface PerformanceData {
  source: "API Ninjas";
  /** The aircraft API Ninjas matched, which may be a variant of the one asked for. */
  matchedAircraft: string;
  cruiseSpeedKt: number | null;
  maxSpeedKt: number | null;
  ceilingFt: number | null;
  rangeNm: number | null;
  takeoffGroundRunFt: number | null;
  landingGroundRollFt: number | null;
  emptyWeightLbs: number | null;
  grossWeightLbs: number | null;
  /** Gross minus empty weight. */
  usefulLoadLbs: number | null;
}

export function performanceOf(aircraft: NinjasAircraft): PerformanceData {
  const gross = aircraft.gross_weight_lbs;
  const empty = aircraft.empty_weight_lbs;
  return {
    source: "API Ninjas",
    matchedAircraft: `${aircraft.manufacturer} ${aircraft.model}`,
    cruiseSpeedKt: aircraft.cruise_speed_knots,
    maxSpeedKt: aircraft.max_speed_knots,
    ceilingFt: aircraft.ceiling_ft,
    rangeNm: aircraft.range_nautical_miles,
    takeoffGroundRunFt: aircraft.takeoff_ground_run_ft,
    landingGroundRollFt: aircraft.landing_ground_roll_ft,
    emptyWeightLbs: empty,
    grossWeightLbs: gross,
    usefulLoadLbs: gross !== null && empty !== null ? gross - empty : null,
  };
}

/** Up to 10 aircraft matching manufacturer and model. Throws on a network or HTTP failure. */
export async function queryApiNinjas(
  apiKey: string,
  query: { manufacturer?: string; model: string },
): Promise<NinjasAircraft[]> {
  const params = new URLSearchParams({ model: query.model, limit: "10" });
  if (query.manufacturer) params.set("manufacturer", query.manufacturer);
  const response = await fetch(`https://api.api-ninjas.com/v1/aircraft?${params.toString()}`, {
    headers: { "X-Api-Key": apiKey, "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`API Ninjas answered HTTP ${String(response.status)}`);
  return z.array(ninjasAircraft).parse(await response.json());
}
