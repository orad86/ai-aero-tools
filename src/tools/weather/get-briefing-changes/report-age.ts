// Reports that should be there and are not. ICAO Annex 3 (20th edition): METARs are issued hourly, or
// half-hourly by regional agreement (4.3.1); a TAF valid for less than 12 hours every 3 hours, a
// longer one every 6 hours (6.2.6).

import type { DecodedMetar, DecodedTaf } from "../../../utils/weather/aviation-weather";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** How far back METARs are asked for. */
export const METAR_HISTORY_HR = 3;
/** Time allowed past the issue cycle before a report counts as overdue (this tool's own values). */
const METAR_GRACE_MIN = 15;
const TAF_GRACE_MIN = 60;

const METAR_CYCLE_MIN = 60;
const SHORT_TAF_CYCLE_MIN = 3 * 60;
const LONG_TAF_CYCLE_MIN = 6 * 60;
const LONG_TAF_VALIDITY_HR = 12;

export interface ReportIssue {
  icao: string;
  report: "METAR" | "TAF";
  status: "missing" | "overdue";
  /** Time of the newest report; null when missing. */
  newestUtc: string | null;
  ageMin: number | null;
  /** The age from which it counts as overdue; null when missing. */
  overdueAfterMin: number | null;
}

const missing = (icao: string, report: ReportIssue["report"]): ReportIssue => ({
  icao,
  report,
  status: "missing",
  newestUtc: null,
  ageMin: null,
  overdueAfterMin: null,
});

function overdue(
  report: Pick<ReportIssue, "icao" | "report" | "overdueAfterMin">,
  newestUtc: string,
  nowMs: number,
): ReportIssue[] {
  const ageMin = Math.round((nowMs - Date.parse(newestUtc)) / MINUTE_MS);
  return ageMin > (report.overdueAfterMin ?? Infinity)
    ? [{ ...report, status: "overdue", newestUtc, ageMin }]
    : [];
}

export function metarIssues(
  icao: string,
  metar: DecodedMetar | undefined,
  nowMs: number,
): ReportIssue[] {
  if (!metar) return [missing(icao, "METAR")];
  const overdueAfterMin = METAR_CYCLE_MIN + METAR_GRACE_MIN;
  return overdue({ icao, report: "METAR", overdueAfterMin }, metar.observedAtUtc, nowMs);
}

export function tafIssues(icao: string, taf: DecodedTaf | undefined, nowMs: number): ReportIssue[] {
  if (!taf || Date.parse(taf.validToUtc) <= nowMs) return [missing(icao, "TAF")];
  const validityHr = (Date.parse(taf.validToUtc) - Date.parse(taf.validFromUtc)) / HOUR_MS;
  const cycleMin = validityHr < LONG_TAF_VALIDITY_HR ? SHORT_TAF_CYCLE_MIN : LONG_TAF_CYCLE_MIN;
  const overdueAfterMin = cycleMin + TAF_GRACE_MIN;
  return overdue({ icao, report: "TAF", overdueAfterMin }, taf.issuedAtUtc, nowMs);
}
