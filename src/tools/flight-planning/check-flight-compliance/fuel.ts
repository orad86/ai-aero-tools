// Minimum fuel under 91.151 / 91.167, their Part 121 / 135 counterparts, 121.645(b) (flag and
// supplemental turbojets) and the ICAO Annex 6 / EASA basic fuel scheme.

import { round } from "../../../utils/geodesy";
import type { ComplianceCheck } from "./rules";
import type { CheckFlightComplianceInput } from "./schema";

export interface FuelBreakdown {
  taxiLbs: number;
  tripLbs: number;
  contingencyLbs: number;
  alternateLbs: number;
  reserveLbs: number;
  reserveMin: number;
  holdingLbs: number;
  totalLbs: number;
}

interface ReserveRule {
  minutes: number;
  regulation: string;
  /** True when the reserve is flown at holding speed (1,500 ft), false at normal cruise. */
  isHolding: boolean;
}

const ICAO_FUEL_RULE = "ICAO Annex 6 Part I 4.3.6.3 / EASA CAT.OP.MPA.181";
/** 121.645(b)(2): 10 % of the time to the destination. */
const FLAG_CONTINGENCY_FRACTION = 0.1;
/** ICAO / EASA: contingency at least 5 minutes at holding speed 1,500 ft above the destination. */
const ICAO_MIN_CONTINGENCY_MIN = 5;

/**
 * Final reserve, minutes, and the rule that sets it (airplanes): IFR 45 min (91.167, 135.223, 121.639);
 * VFR 30 min by day, 45 at night (91.151, 135.209); Part 121 domestic 45 min (121.639); flag and
 * supplemental turbojets 30 min holding at 1,500 ft (121.645(b)(4)); ICAO / EASA turbine 30 min holding.
 */
export function reserveRule(input: CheckFlightComplianceInput): ReserveRule {
  if (input.operationType === "part121_flag")
    return { minutes: 30, regulation: "121.645(b)", isHolding: true };
  if (input.operationType === "icao")
    return { minutes: 30, regulation: ICAO_FUEL_RULE, isHolding: true };
  if (input.operationType === "part121")
    return { minutes: 45, regulation: "121.639", isHolding: false };
  if (input.flightRules === "IFR")
    return {
      minutes: 45,
      regulation: input.operationType === "part135" ? "135.223" : "91.167",
      isHolding: false,
    };
  return {
    minutes: input.isNight ? 45 : 30,
    regulation: input.operationType === "part135" ? "135.209" : "91.151",
    isHolding: false,
  };
}

const holdingFlowPph = (input: CheckFlightComplianceInput) =>
  input.holdingFuelFlowPph ?? input.cruiseFuelFlowPph;

/** Contingency fuel: the operator's, or the rule's when that is more. */
function contingencyLbs(input: CheckFlightComplianceInput): number {
  const given = input.contingencyFuelLbs;
  if (input.operationType === "part121_flag") {
    const minutes = (input.enRouteTimeMin ?? 0) * FLAG_CONTINGENCY_FRACTION;
    return Math.max(given, (input.cruiseFuelFlowPph * minutes) / 60);
  }
  if (input.operationType === "icao") {
    const percent = (input.tripFuelLbs * input.contingencyPercent) / 100;
    const holding = (holdingFlowPph(input) * ICAO_MIN_CONTINGENCY_MIN) / 60;
    return Math.max(given, percent, holding);
  }
  return given;
}

export function fuelBreakdown(
  input: CheckFlightComplianceInput,
  isAlternateRequired: boolean,
): FuelBreakdown {
  const rule = reserveRule(input);
  const alternateLbs = isAlternateRequired ? input.alternateFuelLbs : 0;
  const reserveFlowPph = rule.isHolding ? holdingFlowPph(input) : input.cruiseFuelFlowPph;
  const reserveLbs = (reserveFlowPph * rule.minutes) / 60;
  const contingency = contingencyLbs(input);
  const parts = [input.taxiFuelLbs, input.tripFuelLbs, contingency, alternateLbs, reserveLbs];
  const total = parts.reduce((sum, value) => sum + value, input.holdingFuelLbs);
  return {
    taxiLbs: round(input.taxiFuelLbs),
    tripLbs: round(input.tripFuelLbs),
    contingencyLbs: round(contingency),
    alternateLbs: round(alternateLbs),
    reserveLbs: round(reserveLbs),
    reserveMin: rule.minutes,
    holdingLbs: round(input.holdingFuelLbs),
    totalLbs: round(total),
  };
}

/** How the flag and ICAO figures were found, and what they leave out. */
export function fuelNotes(input: CheckFlightComplianceInput): string[] {
  const { operationType } = input;
  if (operationType !== "part121_flag" && operationType !== "icao") return [];
  const notes =
    operationType === "part121_flag"
      ? [
          "Contingency: 10 % of enRouteTimeMin at cruiseFuelFlowPph (121.645(b)(2)), or contingencyFuelLbs when more.",
          "121.645(c) (no alternate available: 2 hours at normal cruise) is not checked.",
        ]
      : [
          `Contingency: ${String(input.contingencyPercent)} % of trip fuel, at least 5 minutes holding, or contingencyFuelLbs when more.`,
          "Additional fuel (e.g. ETOPS critical fuel) and discretionary fuel are not included; the 30-minute final reserve is for turbine aeroplanes (45 minutes for reciprocating engines).",
        ];
  if (input.holdingFuelFlowPph === undefined)
    notes.push(
      "The 30-minute holding reserve is at cruiseFuelFlowPph: give holdingFuelFlowPph (usually lower) from the AFM / FCOM.",
    );
  return notes;
}

/**
 * Alternate fuel the caller gave that the rule does not ask for. It stays out of the required total, so
 * say so, and say whether the fuel on board covers it too. Null when there is none.
 */
export function uncountedAlternateFuel(
  input: CheckFlightComplianceInput,
  fuel: FuelBreakdown,
  isAlternateRequired: boolean,
): { isCovered: boolean; text: string } | null {
  const given = input.alternateFuelLbs;
  if (isAlternateRequired || given === 0) return null;
  const withAlternate = fuel.totalLbs + given;
  const shortLbs = round(withAlternate - input.fuelOnboardLbs);
  const isCovered = shortLbs <= 0;
  const text =
    `alternateFuelLbs (${String(round(given))} lbs) is not in the required fuel: the rule needs no alternate for this flight. ` +
    `With it the flight needs ${String(round(withAlternate))} lbs; the fuel on board ` +
    (isCovered ? "covers that too." : `is ${String(shortLbs)} lbs short of that.`);
  return { isCovered, text };
}

function fuelParts(input: CheckFlightComplianceInput, fuel: FuelBreakdown): string {
  const names = [
    fuel.taxiLbs > 0 ? "taxi" : "",
    "trip",
    fuel.contingencyLbs > 0 ? "contingency" : "",
    fuel.alternateLbs > 0 ? "alternate" : "",
  ].filter((name) => name !== "");
  const kind = reserveRule(input).isHolding ? "holding reserve" : "reserve";
  return `${names.join(" + ")} + ${String(fuel.reserveMin)}-minute ${kind}`;
}

export function fuelCheck(input: CheckFlightComplianceInput, fuel: FuelBreakdown): ComplianceCheck {
  const { regulation } = reserveRule(input);
  const isEnough = input.fuelOnboardLbs >= fuel.totalLbs;
  const parts = fuelParts(input, fuel);
  return {
    regulation,
    description: `${input.flightRules} fuel`,
    status: isEnough ? "pass" : "fail",
    details: isEnough
      ? `Fuel on board covers ${parts}.`
      : `Short by ${String(round(fuel.totalLbs - input.fuelOnboardLbs))} lbs for ${parts}.`,
    requiredValue: `${String(fuel.totalLbs)} lbs`,
    actualValue: `${String(round(input.fuelOnboardLbs))} lbs`,
  };
}
