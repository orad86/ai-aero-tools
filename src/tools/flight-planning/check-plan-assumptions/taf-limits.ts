// Compares a TAF with the caller's limits over a window. The window is cut where the TAF changes, so
// each part has one forecast (two while a BECMG is under way: ICAO Annex 3 lets the change happen at
// any time in its period, so worsening counts from its start and improvement from its end).

import type { DecodedTaf } from "../../../utils/weather/aviation-weather";
import { periodText } from "../../../utils/notam/notam-relevance";
import {
  changeTimes,
  prevailingAt,
  temporaryGroupsAt,
  type TemporaryConditions,
} from "../../../utils/weather/taf-window";
import type { CheckPeriod, ForecastValue, LimitCheck, Outcome } from "./types";

export interface Reading {
  /** Infinity when nothing limits, e.g. no ceiling. */
  value: number;
  /** False for a value that only may be reached: a variable wind taken from the worst direction. */
  isCertain: boolean;
}

export interface Limit {
  measure: LimitCheck["measure"];
  unit: LimitCheck["unit"];
  limit: number;
  /** True for a minimum (ceiling), false for a maximum (crosswind). */
  isMinimum: boolean;
  /** The forecast's value; null when it doesn't give one. */
  read: (conditions: TemporaryConditions) => Reading | null;
}

interface PartResult {
  prevailing: ForecastValue[];
  possible: ForecastValue[];
  /** The TAF covers this part and gives the element. */
  isCovered: boolean;
}

function forecastValue(limit: Limit, value: number, part: CheckPeriod): ForecastValue {
  const times = {
    fromUtc: new Date(part.fromMs).toISOString(),
    toUtc: new Date(part.toMs).toISOString(),
  };
  if (value === Infinity) return { value: null, margin: null, ...times };
  const margin = limit.isMinimum ? value - limit.limit : limit.limit - value;
  return { value, margin: Math.round(margin * 10) / 10, ...times };
}

function comparePart(taf: DecodedTaf, limit: Limit, part: CheckPeriod): PartResult {
  const prevailing = prevailingAt(taf, part.fromMs).map(limit.read);
  const known = prevailing.filter((reading) => reading !== null);
  const temporary = temporaryGroupsAt(taf, part.fromMs)
    .map(limit.read)
    .filter((reading) => reading !== null);
  const toValue = ({ value }: Reading) => forecastValue(limit, value, part);
  return {
    prevailing: known.filter(({ isCertain }) => isCertain).map(toValue),
    possible: [...known.filter(({ isCertain }) => !isCertain), ...temporary].map(toValue),
    isCovered: prevailing.length > 0 && known.length === prevailing.length,
  };
}

const marginOf = ({ margin }: ForecastValue): number => margin ?? Infinity;

/** The smallest margin; the earliest of equals. */
const worst = (values: ForecastValue[]): ForecastValue | null =>
  values.reduce<ForecastValue | null>(
    (found, value) => (found === null || marginOf(value) < marginOf(found) ? value : found),
    null,
  );

const isBeyond = (value: ForecastValue | null): boolean => value !== null && marginOf(value) < 0;

interface LimitResult {
  check: LimitCheck;
  uncovered: CheckPeriod[];
}

function compareLimit(taf: DecodedTaf, limit: Limit, parts: CheckPeriod[]): LimitResult {
  const results = parts.map((part) => comparePart(taf, limit, part));
  return {
    check: {
      measure: limit.measure,
      unit: limit.unit,
      limit: limit.limit,
      prevailing: worst(results.flatMap(({ prevailing }) => prevailing)),
      possible: worst(results.flatMap(({ possible }) => possible)),
    },
    uncovered: parts.filter((_, index) => results[index]?.isCovered !== true),
  };
}

function partsOf(taf: DecodedTaf, period: CheckPeriod): CheckPeriod[] {
  const times = changeTimes([taf], period.fromMs, period.toMs);
  return times.slice(1).map((toMs, index) => ({ fromMs: times[index] ?? toMs, toMs }));
}

const amount = (value: number, unit: string) => `${value.toLocaleString("en-US")} ${unit}`;

const NOTHING_LIMITS: Partial<Record<LimitCheck["measure"], string>> = {
  ceiling: "no ceiling",
  visibility: "visibility 6 SM (10 km) or more",
};

function valueText(check: LimitCheck, forecast: ForecastValue, isPossible: boolean): string {
  const { measure, unit, limit } = check;
  const what =
    forecast.value === null
      ? (NOTHING_LIMITS[measure] ?? measure)
      : `${measure} ${amount(forecast.value, unit)}`;
  const when = periodText({
    fromMs: Date.parse(forecast.fromUtc),
    toMs: Date.parse(forecast.toUtc),
  });
  const isWithin = isBeyond(forecast) ? "beyond" : "within";
  return `${isPossible ? "possible" : "forecast"} ${what}, ${isWithin} the limit of ${amount(limit, unit)}${forecast.value === null ? "" : ` (${when})`}`;
}

/** The value that decides the check: a prevailing one beyond the limit, else a possible one, else the prevailing. */
function decidingText(check: LimitCheck): string | null {
  const { prevailing, possible } = check;
  if (prevailing && isBeyond(prevailing)) return valueText(check, prevailing, false);
  if (possible && isBeyond(possible)) return valueText(check, possible, true);
  if (prevailing) return valueText(check, prevailing, false);
  return possible && valueText(check, possible, true);
}

const sentence = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

function statusOf(checks: LimitCheck[], isAllCovered: boolean): Outcome["status"] {
  if (checks.some(({ prevailing }) => isBeyond(prevailing))) return "broken";
  if (checks.some(({ possible }) => isBeyond(possible))) return "at_risk";
  return isAllCovered ? "holds" : "unknown";
}

/** The TAF against every limit, over the part of the window still ahead. */
export function compareWithTaf(taf: DecodedTaf, limits: Limit[], period: CheckPeriod): Outcome {
  const parts = partsOf(taf, period);
  const results = limits.map((limit) => compareLimit(taf, limit, parts));
  const checks = results.map(({ check }) => check);
  const uncovered = [...new Set(results.flatMap((result) => result.uncovered))];
  const findings = checks.map(decidingText).filter((text) => text !== null);
  const gaps = uncovered.map(periodText).join(", ");
  return {
    status: statusOf(checks, uncovered.length === 0),
    summary:
      sentence(findings.join("; ") || "nothing to compare") +
      (gaps ? ` The TAF gives no forecast to compare for ${gaps}.` : ""),
    limits: checks,
    evidence: [{ source: "TAF", id: null, reason: null, text: taf.raw }],
    notes: [],
  };
}
