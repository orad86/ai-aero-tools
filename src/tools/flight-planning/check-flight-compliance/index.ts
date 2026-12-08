// check_flight_compliance: fuel and IFR-alternate rules for a planned flight.

import { defineTool } from "../../define-tool";
import { checkFlightCompliance } from "./logic";
import { checkFlightComplianceInput } from "./schema";

export const checkFlightComplianceTool = defineTool({
  name: "check_flight_compliance",
  description:
    "Checks a planned airplane flight against the US fuel and IFR-alternate rules: 14 CFR 91.151 / 91.167 " +
    "(and 135.209 / 135.223 / 121.639) for fuel and 91.169 (1-2-3 rule, standard alternate minimums). " +
    "Inputs: flightRules, operationType, destinationForecast (ceilingFt, visibilitySm), optional alternateIcao and " +
    "alternateForecast, fuelOnboardLbs, tripFuelLbs, alternateFuelLbs, cruiseFuelFlowPph (sets the 30/45-minute reserve). " +
    "Returns isCompliant, checks (regulation, status pass/fail/warning/not_applicable, details), isAlternateRequired, " +
    "fuel breakdown and fuelDeficitLbs. Planning aid; the pilot in command decides. " +
    "Pairs well with: get_metar_taf, calculate_fuel_profile.",
  input: checkFlightComplianceInput,
  example: {
    flightRules: "IFR",
    destinationForecast: { ceilingFt: 1200, visibilitySm: 4 },
    alternateIcao: "LLHA",
    alternateForecast: { ceilingFt: 2500, visibilitySm: 6, hasPrecisionApproach: true },
    fuelOnboardLbs: 600,
    tripFuelLbs: 300,
    alternateFuelLbs: 80,
    cruiseFuelFlowPph: 120,
  },
  run: checkFlightCompliance,
});

export { checkFlightComplianceInput } from "./schema";
export type { CheckFlightComplianceInput } from "./schema";
export type { ComplianceResult } from "./logic";
export type { ComplianceCheck } from "./rules";
export type { FuelBreakdown } from "./fuel";
