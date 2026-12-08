// The briefing's own weight and balance, from the caller's loading and the aircraft's profile: the
// one the loading names, else the built-in profile of the flight's aircraft type (typical values are
// flagged). Trip fuel comes from the loading, else from the nav log's trip fuel.

import { envelopeChartSvg } from "../../aircraft/calculate-weight-balance/chart";
import { weightBalanceHtml } from "../../aircraft/calculate-weight-balance/html";
import {
  calculateWeightBalance,
  profileFor,
  type WeightBalanceResult,
} from "../../aircraft/calculate-weight-balance/logic";
import {
  BUILT_IN_PROFILES,
  builtInModelFor,
} from "../../aircraft/calculate-weight-balance/profiles";
import {
  calculateWeightBalanceInput,
  type CalculateWeightBalanceInput,
} from "../../aircraft/calculate-weight-balance/schema";
import type { BriefingLoading } from "./schema";

export interface BriefingWeightBalance {
  result: WeightBalanceResult;
  formattedHtml: string;
  notes: string[];
}

/** The loading with the profile filled in from the aircraft type, validated as calculate_weight_balance does. */
export function completeLoading(
  loading: BriefingLoading,
  aircraftType: string,
): CalculateWeightBalanceInput {
  const model = builtInModelFor(aircraftType);
  const hasProfile = loading.aircraftModel !== undefined || loading.aircraft !== undefined;
  if (!hasProfile && !model)
    throw new Error(
      `no built-in profile for ${aircraftType}: ask for its weight-and-balance profile (loading.aircraft)`,
    );
  const filled = hasProfile ? loading : { ...loading, aircraftModel: model ?? undefined };
  const parsed = calculateWeightBalanceInput.safeParse(filled);
  if (!parsed.success)
    throw new Error(parsed.error.issues.map((issue) => issue.message).join("; "));
  return parsed.data;
}

/** Fuel on board at takeoff, lbs, from the loading. */
export function loadingFuelLbs(loading: CalculateWeightBalanceInput): number {
  return loading.fuelGal * profileFor(loading).fuelDensityLbsPerGal;
}

/** What to ask for when there is no loading: the stations of the type's profile, when it has one. */
export function loadingAsk(aircraftType: string): string {
  const model = builtInModelFor(aircraftType);
  if (!model)
    return `the ${aircraftType}'s weight-and-balance profile and its loading (people, baggage, fuel)`;
  const stations = BUILT_IN_PROFILES[model].stations.map((station) => station.id).join(", ");
  return `the loading of the ${aircraftType}: weight in pounds at each station used (${stations}) and fuel in US gallons (loading.stationLoads, loading.fuelGal)`;
}

/** W&B for the loading; `tripFuelLbs` (from the nav log) gives the landing condition when the loading has none. */
export function briefingWeightBalance(
  loading: CalculateWeightBalanceInput,
  tripFuelLbs: number | null,
): BriefingWeightBalance {
  const notes: string[] = [];
  let input = loading;
  if (loading.tripFuelGal === undefined && tripFuelLbs !== null) {
    const tripFuelGal = tripFuelLbs / profileFor(loading).fuelDensityLbsPerGal;
    if (tripFuelGal <= loading.fuelGal) {
      input = { ...loading, tripFuelGal: Math.round(tripFuelGal * 10) / 10 };
      notes.push("Landing weight uses the nav log's trip fuel.");
    } else {
      notes.push("The nav log's trip fuel exceeds the fuel loaded: no landing condition.");
    }
  }
  const result = calculateWeightBalance(input);
  const chart = envelopeChartSvg(profileFor(input), result.conditions);
  return {
    result,
    formattedHtml: weightBalanceHtml(result, chart),
    notes: [...notes, ...result.notes],
  };
}
