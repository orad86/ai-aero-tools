// NOTAMs from either source in one shape.

import type { NotamifyNotam } from "../../../utils/notam-api";
import { parseNotamGeo, type NotamGeo } from "../../../utils/notam/notam-parser";
import type { SkylinkNotam } from "../../../utils/notam/skylink";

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
  /** B) is later than now: not in force yet. */
  isUpcoming: boolean;
  /** D) hours or days it is active within B) to C), as written; null when none. */
  schedule: string | null;
  /** Full ICAO text. */
  text: string;
  /** Notamify's plain-language summary; null from SkyLink. */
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

/** The D) item. Only what precedes E) is read: the E) text may have its own list "A) ... D) ...". */
function scheduleOf(text: string): string | null {
  const [items = "", ...body] = text.split(/\bE\)/);
  if (body.length === 0) return null;
  return /\bD\)\s*([\s\S]*\S)/.exec(items)?.[1]?.replace(/\s+/g, " ") ?? null;
}

/** True when a start time is later than now; false when it is unknown. */
export const isLaterThanNow = (startUtc: string | null): boolean =>
  startUtc !== null && Date.parse(startUtc) > Date.now();

const summaryOf = (notam: NotamifyNotam): string | null =>
  notam.interpretation?.excerpt ?? notam.interpretation?.description ?? null;

function validityOf(notam: NotamifyNotam, text: string) {
  const isPermanent = notam.is_permanent ?? false;
  const startUtc = isoOrNull(notam.starts_at);
  return {
    startUtc,
    endUtc: isPermanent ? null : isoOrNull(notam.ends_at),
    isPermanent,
    isEndEstimated: notam.is_estimated ?? hasEstimatedEnd(text),
    isUpcoming: isLaterThanNow(startUtc),
    schedule: scheduleOf(text),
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

// SkyLink times are YYYYMMDDHHMM UTC; an end may carry EST or be PERM.
const skylinkTime = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/;
function isoFromSkylink(value: string | null | undefined): string | null {
  const match = value ? skylinkTime.exec(value) : null;
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  return `${year ?? ""}-${month ?? ""}-${day ?? ""}T${hour ?? ""}:${minute ?? ""}:00Z`;
}

/** The ICAO series/number/year from the raw text (A0701/26); else SkyLink's own id. */
function skylinkId(notam: SkylinkNotam): string {
  const first = notam.raw.trim().split(/\s+/)[0] ?? "";
  if (/^[A-Z]\d{4}\/\d{2}$/.test(first)) return first;
  return notam.notam_id ?? first;
}

export function fromSkylink(notam: SkylinkNotam): Notam {
  const text = notam.raw;
  const isPermanent = notam.expiration?.trim() === "PERM";
  const startUtc = isoFromSkylink(notam.effective);
  return {
    id: skylinkId(notam),
    location: notam.location ?? locationOf(text),
    qcode: notam.q_code ?? qcodeOf(text),
    startUtc,
    endUtc: isPermanent ? null : isoFromSkylink(notam.expiration),
    isPermanent,
    isEndEstimated: (notam.expiration?.trim() ?? "").endsWith("EST") || hasEstimatedEnd(text),
    isUpcoming: isLaterThanNow(startUtc),
    schedule: scheduleOf(text),
    text,
    summary: null,
    geo: parseNotamGeo(text, notam.body ?? undefined),
  };
}
