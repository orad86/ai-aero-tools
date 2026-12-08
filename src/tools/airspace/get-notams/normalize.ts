// NOTAMs from either source in one shape.

import type { NotamifyNotam } from "../../../utils/notam-api";
import type { NotamGeo } from "../../../utils/notam/notam-parser";
import type { ScrapedNotam } from "../../../utils/notam/notam-scraper";

export interface Notam {
  /** Series, number and year, e.g. "A1234/26". */
  id: string;
  /** The A) location, e.g. LLBG or LLLL. */
  location: string | null;
  /** Q-code, e.g. QMRLC (runway closed). */
  qcode: string | null;
  /** B) start, ISO-8601 UTC. */
  startUtc: string | null;
  /** C) end, ISO-8601 UTC; null when permanent or not given. */
  endUtc: string | null;
  isPermanent: boolean;
  /** C) end marked EST (estimated). */
  isEndEstimated: boolean;
  /** Full ICAO text. */
  text: string;
  /** Notamify's plain-language summary; null from notams.online. */
  summary: string | null;
  /** Position, radius, polygon and altitude bounds parsed from the Q-line and E) text. */
  geo: NotamGeo | null;
}

const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T/;
const isoOrNull = (value: string | null | undefined): string | null => {
  if (!value || !ISO_PATTERN.test(value)) return null;
  return /Z|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`;
};

const qcodeOf = (text: string): string | null => /\/(Q[A-Z]{4})\//.exec(text)?.[1] ?? null;
const locationOf = (text: string): string | null => /\bA\)\s*([A-Z]{4})\b/.exec(text)?.[1] ?? null;
const hasEstimatedEnd = (text: string) => /\bC\)\s*\d{10}\s*EST\b/.test(text);

const summaryOf = (notam: NotamifyNotam): string | null =>
  notam.interpretation?.excerpt ?? notam.interpretation?.description ?? null;

function validityOf(notam: NotamifyNotam, text: string) {
  const isPermanent = notam.is_permanent ?? false;
  return {
    startUtc: isoOrNull(notam.starts_at),
    endUtc: isPermanent ? null : isoOrNull(notam.ends_at),
    isPermanent,
    isEndEstimated: notam.is_estimated ?? hasEstimatedEnd(text),
  };
}

export function fromNotamify(notam: NotamifyNotam): Notam {
  const text = notam.icao_message ?? notam.message ?? "";
  return {
    id: notam.notam_number,
    location: notam.location ?? notam.icao_code ?? locationOf(text),
    qcode: notam.qcode ?? qcodeOf(text),
    ...validityOf(notam, text),
    text,
    summary: summaryOf(notam),
    geo: notam.geo,
  };
}

export function fromNotamsOnline(notam: ScrapedNotam): Notam {
  return {
    id: notam.id,
    location: locationOf(notam.text),
    qcode: qcodeOf(notam.text),
    startUtc: isoOrNull(notam.effectiveStart),
    endUtc: isoOrNull(notam.effectiveEnd),
    isPermanent: notam.effectiveEnd === "PERM",
    isEndEstimated: notam.effectiveEnd === "EST" || hasEstimatedEnd(notam.text),
    text: notam.text,
    summary: null,
    geo: notam.geo,
  };
}
