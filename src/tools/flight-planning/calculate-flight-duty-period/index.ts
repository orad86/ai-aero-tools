// calculate_flight_duty_period: 14 CFR Part 117 flight time, FDP, cumulative and rest limits.

import { defineTool } from "../../define-tool";
import { calculateFlightDutyPeriod } from "./logic";
import { calculateFlightDutyPeriodInput } from "./schema";

export const calculateFlightDutyPeriodTool = defineTool({
  name: "calculate_flight_duty_period",
  description:
    "Flightcrew duty limits under 14 CFR Part 117 (US Part 121 passenger operations) for one flight duty period (FDP). " +
    "Inputs: reportTimeLocal (acclimated), flightSegments, pilots (2 unaugmented, 3 or 4 augmented with restFacilityClass), isAcclimated, " +
    "optional plannedFlightTimeHr, plannedFdpHr and history (flight time and FDP totals in the 672-hour, 365-day and 168-hour windows, rest before the FDP, longest rest in 168 hours). " +
    "Returns maxFlightTimeHr (Table A, or 13 / 17 h augmented), maxFdpHr (Table B or C, 30 min less when not acclimated), checks (rule, citation, limit, value, unit, status pass / fail / not_checked), " +
    "isWithinLimits, missingData (figures to ask for) and notes. Extensions (117.19) are named, never planned. Planning aid. " +
    "Pairs well with: generate_nav_log, get_cfr_section.",
  input: calculateFlightDutyPeriodInput,
  example: {
    reportTimeLocal: "07:30",
    flightSegments: 1,
    pilots: 3,
    restFacilityClass: 1,
    plannedFlightTimeHr: 12.5,
    plannedFdpHr: 14,
  },
  run: calculateFlightDutyPeriod,
});

export { calculateFlightDutyPeriodInput } from "./schema";
export type { CalculateFlightDutyPeriodInput } from "./schema";
export type { FlightDutyPeriodResult, DutyCheck } from "./logic";
