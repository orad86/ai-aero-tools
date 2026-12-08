import { round } from "../../../utils/geodesy";
import { windComponents } from "../shared/wind";
import type { CompareSpeedProfilesInput } from "./schema";

export interface SpeedProfile {
  name: string;
  tasKt: number;
  groundSpeedKt: number;
  tripTimeMin: number;
  tripFuelLbs: number;
  fuelOnLandingLbs: number;
  nmPerLb: number;
  /** Lands with at least the reserve. */
  hasReserve: boolean;
}

export interface SpeedProfilesResult {
  options: SpeedProfile[];
  minTime: string;
  minFuel: string;
  /** Null when no option lands with the reserve. */
  recommended: string | null;
  recommendationReason: string;
  tradeoff: { timeSavedMin: number; extraFuelLbs: number; minutesPerLb: number };
  explanation: string;
}

/** Margin over the reserve the recommendation keeps. */
const RESERVE_MARGIN = 1.1;

function profileOf(
  input: CompareSpeedProfilesInput,
  option: CompareSpeedProfilesInput["speedOptions"][number],
): SpeedProfile {
  const { groundSpeedKt } = windComponents({
    tasKt: option.tasKt,
    trackDeg: input.trueCourseDeg,
    windDirectionDeg: input.windDirectionDeg ?? 0,
    windSpeedKt: input.windSpeedKt ?? 0,
  });
  if (groundSpeedKt === 0)
    throw new Error(
      `The wind stops all progress at "${option.name}" (${String(option.tasKt)} kt).`,
    );
  const hours = input.routeDistanceNm / groundSpeedKt;
  const tripFuel = hours * option.fuelFlowPph;
  const onLanding = input.fuelOnboardLbs - tripFuel;
  return {
    name: option.name,
    tasKt: option.tasKt,
    groundSpeedKt: round(groundSpeedKt),
    tripTimeMin: round(hours * 60),
    tripFuelLbs: round(tripFuel),
    fuelOnLandingLbs: round(onLanding),
    nmPerLb: round(input.routeDistanceNm / tripFuel, 3),
    hasReserve: onLanding >= input.reserveFuelLbs,
  };
}

function recommend(input: CompareSpeedProfilesInput, options: SpeedProfile[]) {
  const comfortable = options.filter(
    (option) => option.fuelOnLandingLbs >= input.reserveFuelLbs * RESERVE_MARGIN,
  );
  const fastest = [...comfortable].sort(
    (first, second) => first.tripTimeMin - second.tripTimeMin,
  )[0];
  if (fastest)
    return {
      recommended: fastest.name,
      reason: "Fastest option that lands with the reserve plus 10%.",
    };
  const thrifty = options
    .filter((option) => option.hasReserve)
    .sort((first, second) => first.tripFuelLbs - second.tripFuelLbs)[0];
  if (thrifty)
    return {
      recommended: thrifty.name,
      reason: "Fuel is tight: least fuel, still landing with the reserve.",
    };
  return {
    recommended: null,
    reason: "No option lands with the reserve: plan a fuel stop or carry more fuel.",
  };
}

/** Trip time and fuel for each cruise option over a fixed distance, wind-corrected (E6B wind triangle). */
export function compareSpeedProfiles(input: CompareSpeedProfilesInput): SpeedProfilesResult {
  const options = input.speedOptions.map((option) => profileOf(input, option));
  const byTime = [...options].sort((first, second) => first.tripTimeMin - second.tripTimeMin);
  const byFuel = [...options].sort((first, second) => first.tripFuelLbs - second.tripFuelLbs);
  const fastest = byTime[0];
  const thriftiest = byFuel[0];
  if (!fastest || !thriftiest) throw new Error("speedOptions is empty.");
  const timeSavedMin = thriftiest.tripTimeMin - fastest.tripTimeMin;
  const extraFuelLbs = fastest.tripFuelLbs - thriftiest.tripFuelLbs;
  const { recommended, reason } = recommend(input, options);
  return {
    options,
    minTime: fastest.name,
    minFuel: thriftiest.name,
    recommended,
    recommendationReason: reason,
    tradeoff: {
      timeSavedMin,
      extraFuelLbs,
      minutesPerLb: extraFuelLbs > 0 ? round(timeSavedMin / extraFuelLbs, 2) : 0,
    },
    explanation:
      `Fastest: ${fastest.name} (${String(fastest.tripTimeMin)} min, ${String(fastest.tripFuelLbs)} lbs). ` +
      `Least fuel: ${thriftiest.name} (${String(thriftiest.tripTimeMin)} min, ${String(thriftiest.tripFuelLbs)} lbs). ` +
      `Going fast saves ${String(timeSavedMin)} min for ${String(extraFuelLbs)} lbs.`,
  };
}
