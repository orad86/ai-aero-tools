// Flight time and flight duty period limits of 14 CFR Part 117 for one FDP, and the cumulative and
// rest limits checked against the history the caller gives. Planning aid: the certificate holder's
// approved schedule and the regulation decide.

import {
  AUGMENTED_FLIGHT_TIME_HR,
  CUMULATIVE_LIMITS_HR,
  MAX_AUGMENTED_SEGMENTS,
  NOT_ACCLIMATED_REDUCTION_HR,
  REST_LIMITS_HR,
  rowAt,
  TABLE_A,
  TABLE_B,
  TABLE_C,
} from "./far117-tables";
import type { CalculateFlightDutyPeriodInput, DutyHistory } from "./schema";

export type CheckStatus = "pass" | "fail" | "not_checked";

export interface DutyCheck {
  rule: string;
  citation: string;
  limit: number;
  /** The figure compared with the limit (history plus this FDP), or null when not given. */
  value: number | null;
  unit: "hours" | "segments";
  status: CheckStatus;
}

export interface FlightDutyPeriodResult {
  maxFlightTimeHr: number;
  flightTimeCitation: string;
  maxFdpHr: number;
  fdpCitation: string;
  isAugmented: boolean;
  checks: DutyCheck[];
  /** false: a limit is exceeded; null: none exceeded but some not checked; true: all pass. */
  isWithinLimits: boolean | null;
  missingData: string[];
  notes: string[];
  explanation: string;
}

const hhmmOf = (time: string) => Number(time.replace(":", ""));

function maxFlightTime(input: CalculateFlightDutyPeriodInput) {
  if (input.pilots === 2) {
    return {
      hours: rowAt(TABLE_A, hhmmOf(input.reportTimeLocal)),
      citation: "117.11(a)(1), Table A",
    };
  }
  const paragraph = input.pilots === 3 ? "117.11(a)(2)" : "117.11(a)(3)";
  return { hours: AUGMENTED_FLIGHT_TIME_HR[input.pilots], citation: paragraph };
}

function maxFdp(input: CalculateFlightDutyPeriodInput) {
  const start = hhmmOf(input.reportTimeLocal);
  const reduction = input.isAcclimated ? 0 : NOT_ACCLIMATED_REDUCTION_HR;
  if (input.pilots === 2) {
    const column = Math.min(input.flightSegments, 7) - 1;
    const hours = rowAt(TABLE_B, start)[column] ?? 0;
    const citation = input.isAcclimated ? "117.13(a), Table B" : "117.13(a)-(b), Table B";
    return { hours: hours - reduction, citation };
  }
  const facility = rowAt(TABLE_C, start)[input.restFacilityClass ?? 3];
  const hours = input.pilots === 3 ? facility[0] : facility[1];
  const citation = input.isAcclimated ? "117.17(a), Table C" : "117.17(a)-(b), Table C";
  return { hours: hours - reduction, citation };
}

interface Rule {
  rule: string;
  citation: string;
  limit: number;
}

/** A maximum: a value above the limit fails. */
const atMost = ({ rule, citation, limit }: Rule, value: number | null): DutyCheck => ({
  rule,
  citation,
  limit,
  value: value === null ? null : Math.round(value * 10) / 10,
  unit: "hours",
  status: value === null ? "not_checked" : value > limit ? "fail" : "pass",
});

/** A minimum (rest): a value below the limit fails. */
const atLeast = ({ rule, citation, limit }: Rule, value: number | undefined): DutyCheck => ({
  rule,
  citation,
  limit,
  value: value ?? null,
  unit: "hours",
  status: value === undefined ? "not_checked" : value < limit ? "fail" : "pass",
});

/** A total given in the history plus this FDP's figure; null when either is missing. */
const withThis = (prior: number | undefined, planned: number | undefined) =>
  prior === undefined || planned === undefined ? null : prior + planned;

const CUMULATIVE = {
  flight672: {
    rule: "Flight time in 672 hours",
    citation: "117.23(b)(1)",
    limit: CUMULATIVE_LIMITS_HR.flightTimeLast672Hours,
  },
  flight365: {
    rule: "Flight time in 365 days",
    citation: "117.23(b)(2)",
    limit: CUMULATIVE_LIMITS_HR.flightTimeLast365Days,
  },
  fdp168: {
    rule: "FDP in 168 hours",
    citation: "117.23(c)(1)",
    limit: CUMULATIVE_LIMITS_HR.fdpLast168Hours,
  },
  fdp672: {
    rule: "FDP in 672 hours",
    citation: "117.23(c)(2)",
    limit: CUMULATIVE_LIMITS_HR.fdpLast672Hours,
  },
} satisfies Record<string, Rule>;

const REST = {
  before: { rule: "Rest before the FDP", citation: "117.25(e)", limit: REST_LIMITS_HR.beforeFdp },
  week: {
    rule: "30 hours free in 168",
    citation: "117.25(b)",
    limit: REST_LIMITS_HR.inLast168Hours,
  },
} satisfies Record<string, Rule>;

function historyChecks(input: CalculateFlightDutyPeriodInput, history: DutyHistory): DutyCheck[] {
  const { plannedFlightTimeHr: flight, plannedFdpHr: fdp } = input;
  return [
    atMost(CUMULATIVE.flight672, withThis(history.flightTimeLast672HoursHr, flight)),
    atMost(CUMULATIVE.flight365, withThis(history.flightTimeLast365DaysHr, flight)),
    atMost(CUMULATIVE.fdp168, withThis(history.fdpLast168HoursHr, fdp)),
    atMost(CUMULATIVE.fdp672, withThis(history.fdpLast672HoursHr, fdp)),
    atLeast(REST.before, history.restBeforeFdpHr),
    atLeast(REST.week, history.longestRestLast168HoursHr),
  ];
}

function segmentCheck(input: CalculateFlightDutyPeriodInput): DutyCheck[] {
  if (input.pilots === 2) return [];
  const limit = MAX_AUGMENTED_SEGMENTS;
  return [
    {
      rule: "Flight segments, augmented",
      citation: "117.17(d)",
      limit,
      value: input.flightSegments,
      unit: "segments",
      status: input.flightSegments > limit ? "fail" : "pass",
    },
  ];
}

const ASKS: Record<string, string> = {
  plannedFlightTimeHr: "the scheduled flight time of this FDP (plannedFlightTimeHr)",
  plannedFdpHr: "the scheduled FDP, report until parked after the last flight (plannedFdpHr)",
  flightTimeLast672HoursHr: "flight time in the 672 hours before this FDP",
  flightTimeLast365DaysHr: "flight time in the 365 days before this FDP",
  fdpLast168HoursHr: "FDP hours in the 168 hours before this FDP",
  fdpLast672HoursHr: "FDP hours in the 672 hours before this FDP",
  restBeforeFdpHr: "the rest immediately before this FDP, from release from duty",
  longestRestLast168HoursHr: "the longest time free from all duty in the 168 hours before this FDP",
};

function missingOf(input: CalculateFlightDutyPeriodInput, history: DutyHistory): string[] {
  const given: Record<string, number | undefined> = {
    plannedFlightTimeHr: input.plannedFlightTimeHr,
    plannedFdpHr: input.plannedFdpHr,
    ...history,
  };
  return Object.keys(ASKS)
    .filter((key) => given[key] === undefined)
    .map((key) => ASKS[key] ?? key);
}

function notesOf(input: CalculateFlightDutyPeriodInput): string[] {
  const notes = [
    "Extensions (117.19) are for unforeseen operational circumstances only: up to 2 hours before takeoff, as needed to land after takeoff; never planned.",
    "Cumulative totals are checked as the history given plus this FDP: give the totals of the windows ending at this FDP's report time.",
    "Not covered: split duty (117.15), reserve (117.21), deadhead rest (117.25(g)), 56 hours' rest after travel across more than 60° longitude (117.25(d)).",
  ];
  if (input.pilots !== 2) {
    notes.push(
      "Augmented FDP also needs 2 consecutive hours of in-flight rest in the second half for the pilot flying the landing and 90 consecutive minutes for the monitoring pilot (117.17(c)).",
    );
  }
  if (!input.isAcclimated) {
    notes.push(
      "Not acclimated: 30 minutes off, from the time where the crew member was last acclimated (117.13(b), 117.17(b)).",
    );
  }
  return notes;
}

function verdict(checks: readonly DutyCheck[]): boolean | null {
  if (checks.some((item) => item.status === "fail")) return false;
  return checks.some((item) => item.status === "not_checked") ? null : true;
}

/** The FDP's flight time and FDP limits, and every check the given figures allow. */
export function calculateFlightDutyPeriod(
  input: CalculateFlightDutyPeriodInput,
): FlightDutyPeriodResult {
  const history = input.history ?? {};
  const flightTime = maxFlightTime(input);
  const fdp = maxFdp(input);
  const checks: DutyCheck[] = [
    atMost(
      { rule: "Flight time", citation: flightTime.citation, limit: flightTime.hours },
      input.plannedFlightTimeHr ?? null,
    ),
    atMost(
      { rule: "Flight duty period", citation: fdp.citation, limit: fdp.hours },
      input.plannedFdpHr ?? null,
    ),
    ...segmentCheck(input),
    ...historyChecks(input, history),
  ];
  const failed = checks.filter((item) => item.status === "fail").map((item) => item.citation);
  return {
    maxFlightTimeHr: flightTime.hours,
    flightTimeCitation: flightTime.citation,
    maxFdpHr: fdp.hours,
    fdpCitation: fdp.citation,
    isAugmented: input.pilots !== 2,
    checks,
    isWithinLimits: verdict(checks),
    missingData: missingOf(input, history),
    notes: notesOf(input),
    explanation:
      `Report ${input.reportTimeLocal}, ${String(input.flightSegments)} segment(s), ${String(input.pilots)} pilots: ` +
      `flight time at most ${String(flightTime.hours)} h (${flightTime.citation}), FDP at most ${String(fdp.hours)} h (${fdp.citation}).` +
      (failed.length > 0 ? ` Exceeded: ${failed.join(", ")}.` : ""),
  };
}
