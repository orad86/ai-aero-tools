// Minimum fuel under 91.151 / 91.167 and their Part 121 / 135 counterparts.

import { round } from "../../../utils/geodesy";
import type { ComplianceCheck } from "./rules";
import type { CheckFlightComplianceInput } from "./schema";

export interface FuelBreakdown {
  tripLbs: number;
  alternateLbs: number;
  reserveLbs: number;
  reserveMin: number;
  holdingLbs: number;
  contingencyLbs: number;
  totalLbs: number;
}

/**
 * Final reserve at normal cruise, minutes, and the rule that sets it (airplanes):
 * IFR 45 min (91.167, 135.223, 121.639); VFR 30 min by day, 45 at night (91.151, 135.209);
 * Part 121 domestic 45 min under either rules (121.639).
 */
export function reserveRule(input: CheckFlightComplianceInput): {
  minutes: number;
  regulation: string;
} {
  if (input.operationType === "part121") return { minutes: 45, regulation: "121.639" };
  if (input.flightRules === "IFR")
    return { minutes: 45, regulation: input.operationType === "part135" ? "135.223" : "91.167" };
  return {
    minutes: input.isNight ? 45 : 30,
    regulation: input.operationType === "part135" ? "135.209" : "91.151",
  };
}

export function fuelBreakdown(
  input: CheckFlightComplianceInput,
  isAlternateRequired: boolean,
): FuelBreakdown {
  const { minutes } = reserveRule(input);
  const alternateLbs = isAlternateRequired ? input.alternateFuelLbs : 0;
  const reserveLbs = (input.cruiseFuelFlowPph * minutes) / 60;
  const total =
    input.tripFuelLbs + alternateLbs + reserveLbs + input.holdingFuelLbs + input.contingencyFuelLbs;
  return {
    tripLbs: round(input.tripFuelLbs),
    alternateLbs: round(alternateLbs),
    reserveLbs: round(reserveLbs),
    reserveMin: minutes,
    holdingLbs: round(input.holdingFuelLbs),
    contingencyLbs: round(input.contingencyFuelLbs),
    totalLbs: round(total),
  };
}

export function fuelCheck(input: CheckFlightComplianceInput, fuel: FuelBreakdown): ComplianceCheck {
  const { regulation } = reserveRule(input);
  const isEnough = input.fuelOnboardLbs >= fuel.totalLbs;
  const parts = fuel.alternateLbs > 0 ? "trip + alternate" : "trip";
  return {
    regulation,
    description: `${input.flightRules} fuel`,
    status: isEnough ? "pass" : "fail",
    details: isEnough
      ? `Fuel on board covers ${parts} + ${String(fuel.reserveMin)}-minute reserve.`
      : `Short by ${String(round(fuel.totalLbs - input.fuelOnboardLbs))} lbs for ${parts} + ${String(fuel.reserveMin)}-minute reserve.`,
    requiredValue: `${String(fuel.totalLbs)} lbs`,
    actualValue: `${String(round(input.fuelOnboardLbs))} lbs`,
  };
}
