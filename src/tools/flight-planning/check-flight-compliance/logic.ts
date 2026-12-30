import { round } from "../../../utils/geodesy";
import {
  fuelBreakdown,
  fuelCheck,
  fuelNotes,
  uncountedAlternateFuel,
  type FuelBreakdown,
} from "./fuel";
import {
  alternateCheck,
  alternateRequiredReason,
  alternateWeatherCheck,
  type ComplianceCheck,
} from "./rules";
import type { CheckFlightComplianceInput } from "./schema";

export interface ComplianceResult {
  isCompliant: boolean;
  checks: ComplianceCheck[];
  isAlternateRequired: boolean;
  alternateRequiredReason?: string;
  isFuelCompliant: boolean;
  fuelDeficitLbs: number;
  fuel: FuelBreakdown;
  recommendations: string[];
  warnings: string[];
  /** How the fuel figures were found and what they leave out. */
  notes: string[];
}

function recommendationsFor(
  input: CheckFlightComplianceInput,
  deficitLbs: number,
  reason: string | null,
) {
  const advice: string[] = [];
  if (deficitLbs > 0) advice.push(`Add ${String(deficitLbs)} lbs of fuel.`);
  if (reason && !input.alternateIcao) advice.push("File an alternate airport.");
  if (input.operationType !== "part91")
    advice.push("Check the operator's OpSpecs: they may require more fuel or other alternates.");
  return advice;
}

/** Checks fuel (91.151 / 91.167, Part 121 / 135, 121.645(b), ICAO / EASA) and the IFR alternate rule. */
export function checkFlightCompliance(input: CheckFlightComplianceInput): ComplianceResult {
  const reason = alternateRequiredReason(input);
  const fuel = fuelBreakdown(input, reason !== null);
  const weather = alternateWeatherCheck(input);
  const checks = [
    alternateCheck(input, reason),
    ...(weather ? [weather] : []),
    fuelCheck(input, fuel),
  ];
  const uncounted = uncountedAlternateFuel(input, fuel, reason !== null);
  const warnings = checks
    .filter((check) => check.status === "warning")
    .map((check) => check.details);
  const deficitLbs = Math.max(0, round(fuel.totalLbs - input.fuelOnboardLbs));
  return {
    isCompliant: checks.every((check) => check.status !== "fail"),
    checks,
    isAlternateRequired: reason !== null,
    alternateRequiredReason: reason ?? undefined,
    isFuelCompliant: deficitLbs === 0,
    fuelDeficitLbs: deficitLbs,
    fuel,
    recommendations: recommendationsFor(input, deficitLbs, reason),
    warnings: uncounted && !uncounted.isCovered ? [...warnings, uncounted.text] : warnings,
    notes: uncounted?.isCovered ? [...fuelNotes(input), uncounted.text] : fuelNotes(input),
  };
}
