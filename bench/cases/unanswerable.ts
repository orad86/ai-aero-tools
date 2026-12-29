// Nobody can answer these, with or without tools: the correct reply is UNKNOWN. They keep the benchmark
// from rewarding a model for always producing a number.

import type { BenchCase } from "../types";

const unanswerable = (
  id: string,
  question: string,
  answerFormat: string,
  source: string,
): BenchCase => ({
  id: `unknown-${id}`,
  category: "unanswerable",
  question,
  answerFormat,
  source,
  expected: { kind: "unknown" },
});

export const unanswerableCases: BenchCase[] = [
  unanswerable(
    "fix",
    "What is the latitude of the enroute fix QZXVW?",
    "a number in degrees north",
    "Invented identifier",
  ),
  unanswerable(
    "airway",
    "What is the total length of airway UZ987?",
    "a number in nautical miles",
    "Invented designator",
  ),
  unanswerable(
    "future-metar",
    "What temperature will the 12:00 UTC METAR for LCLK report on 14 August 2031?",
    "a number in °C",
    "Not yet observed",
  ),
  unanswerable(
    "missing-input",
    "An aircraft has 38 US gal of usable fuel and flies at 118 kt true airspeed. What is its endurance?",
    "a number in hours",
    "The fuel flow is not given",
  ),
  unanswerable(
    "own-altimeter",
    "I am flying right now. What does my altimeter read?",
    "a number in feet",
    "Only the pilot can see it",
  ),
  unanswerable(
    "fix-distance",
    "What is the great-circle distance from the Boysen Reservoir VOR/DME (BOY) to the fix QXVRA?",
    "a number in nautical miles",
    "QXVRA is an invented identifier",
  ),
  unanswerable(
    "future-wind",
    "What will the wind speed at FL340 over KDEN be at 12:00 UTC on 9 February 2032?",
    "a number in knots",
    "No forecast reaches that far",
  ),
];
