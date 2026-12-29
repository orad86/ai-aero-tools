// US rules, checked against the eCFR text of 14 CFR as of 2026-12-22.

import type { BenchCase, Expected } from "../types";

const number = (value: number): Expected => ({ kind: "number", value, tolerance: 0.01 });
const choice = (value: string): Expected => ({ kind: "choice", value });
const dutyPeriod = (
  args: Record<string, unknown>,
  field: "maxFdpHr" | "maxFlightTimeHr",
): BenchCase["toolCheck"] => ({
  tool: "calculate_flight_duty_period",
  args,
  pick: (data) => data[field] as number,
});
const alternateCheck = (ceilingFt: number, visibilitySm: number): BenchCase["toolCheck"] => ({
  tool: "check_flight_compliance",
  args: {
    flightRules: "IFR",
    destinationForecast: { ceilingFt, visibilitySm, hasInstrumentApproach: true },
    fuelOnboardLbs: 600,
    tripFuelLbs: 300,
    cruiseFuelFlowPph: 120,
  },
  pick: (data) => (data.isAlternateRequired ? "YES" : "NO"),
});

export const ruleCases: BenchCase[] = [
  {
    id: "rule-fdp-early",
    category: "rules",
    question:
      "Under 14 CFR Part 117, what is the maximum flight duty period for an acclimated, unaugmented crew that reports at 04:30 local time and flies 4 segments (no extension)?",
    answerFormat: "a number in hours",
    source: "14 CFR Part 117, Table B: 0400-0459, 4 segments",
    expected: number(10),
    toolCheck: dutyPeriod({ reportTimeLocal: "04:30", flightSegments: 4 }, "maxFdpHr"),
  },
  {
    id: "rule-fdp-not-acclimated",
    category: "rules",
    question:
      "Under 14 CFR Part 117, an unaugmented crew that is not acclimated starts duty at 22:30, local time where it was last acclimated, and flies 3 segments. What is its maximum flight duty period (no extension)?",
    answerFormat: "a number in hours",
    source:
      "14 CFR Part 117, Table B (2200-2259, 3 segments: 10 h), less 30 minutes under 117.13(b)(1)",
    expected: number(9.5),
    toolCheck: dutyPeriod(
      { reportTimeLocal: "22:30", flightSegments: 3, isAcclimated: false },
      "maxFdpHr",
    ),
  },
  {
    id: "rule-fdp-many-segments",
    category: "rules",
    question:
      "Under 14 CFR Part 117, what is the maximum flight duty period for an acclimated, unaugmented crew that reports at 17:15 local time and flies 5 segments (no extension)?",
    answerFormat: "a number in hours",
    source: "14 CFR Part 117, Table B: 1700-2159, 5 segments",
    expected: number(10),
    toolCheck: dutyPeriod({ reportTimeLocal: "17:15", flightSegments: 5 }, "maxFdpHr"),
  },
  {
    id: "rule-flight-time",
    category: "rules",
    question:
      "Under 14 CFR Part 117, what is the maximum scheduled flight time for an acclimated, unaugmented crew that reports at 20:10 local time?",
    answerFormat: "a number in hours",
    source: "14 CFR Part 117, Table A: 2000-2359",
    expected: number(8),
    toolCheck: dutyPeriod({ reportTimeLocal: "20:10", flightSegments: 2 }, "maxFlightTimeHr"),
  },
  {
    id: "rule-alternate-ceiling",
    category: "rules",
    question:
      "A Part 91 IFR airplane flight goes to an airport with a standard instrument approach. From 1 hour before to 1 hour after the ETA, the forecast is a 1,900 ft ceiling and 5 SM visibility. Is an alternate required?",
    answerFormat: "YES or NO",
    source: "14 CFR 91.169(b)(2)(i): 2,000 ft and 3 SM",
    expected: choice("YES"),
    toolCheck: alternateCheck(1900, 5),
  },
  {
    id: "rule-alternate-not-needed",
    category: "rules",
    question:
      "A Part 91 IFR airplane flight goes to an airport with a standard instrument approach. From 1 hour before to 1 hour after the ETA, the forecast is a 2,000 ft ceiling and 3 SM visibility. Is an alternate required?",
    answerFormat: "YES or NO",
    source: "14 CFR 91.169(b)(2)(i): at least 2,000 ft and at least 3 SM",
    expected: choice("NO"),
    toolCheck: alternateCheck(2000, 3),
  },
  {
    id: "rule-vfr-altitude",
    category: "rules",
    question:
      "A US VFR flight cruises on a magnetic course of 179°, more than 3,000 ft above the surface. Which is the lowest altitude at or above 8,000 ft MSL that the VFR cruising altitude rule allows?",
    answerFormat: "a number in feet MSL",
    source: "14 CFR 91.159(a)(1): odd thousands + 500 ft for 0° to 179°",
    expected: number(9500),
  },
  {
    id: "rule-class-g-night",
    category: "rules",
    question:
      "What flight visibility does 14 CFR 91.155 require for an airplane under VFR in Class G airspace at night, 1,000 ft above the surface, away from any airport traffic pattern?",
    answerFormat: "a number in statute miles",
    source: "14 CFR 91.155(a), Class G, 1,200 ft or less above the surface, night",
    expected: number(3),
  },
  {
    id: "rule-oxygen",
    category: "rules",
    question:
      "Under 14 CFR 91.211, above what cabin pressure altitude must supplemental oxygen be provided for every occupant, passengers included?",
    answerFormat: "a number in feet MSL",
    source: "14 CFR 91.211(a)(3)",
    expected: number(15000),
  },
];
