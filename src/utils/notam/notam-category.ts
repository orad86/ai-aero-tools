// Sorts a NOTAM for the briefing by its ICAO NOTAM Code (the Q-code of ICAO Doc 8126, AIS Manual,
// and Doc 8400): letters 2-3 name the subject, letters 4-5 its condition, e.g. QMRLC = runway closed.

import { parseQLine } from "./notam-parser";

export type NotamCategory = "critical" | "operational" | "informational";

/** Conditions that put a facility out of use: LC closed, AS unserviceable, AU not available, AW completely withdrawn, AC withdrawn for maintenance. */
const OUT_OF_USE = new Set(["LC", "AS", "AU", "AW", "AC"]);

/** Whether a Q-code's condition (letters 4-5) puts its subject out of use. */
export const isOutOfUse = (qcode: string): boolean => OUT_OF_USE.has(qcode.slice(3, 5));

/** Subject groups whose every subject is critical when out of use: I (ILS/MLS) and N (en-route navaids). */
const CRITICAL_GROUPS = new Set(["I", "N"]);

/** Subjects of other groups that stop the flight when out of use: MA movement area, MR runway, MT threshold, FA aerodrome, FF rescue and fire fighting, FU fuel. Taxiways, aprons and stands are operational. */
const CRITICAL_SUBJECTS = new Set(["MA", "MR", "MT", "FA", "FF", "FU"]);

/** Subject group K (checklists) carries no operational content. */
const CHECKLIST_SUBJECT = "K";

/** Without a Q-code (plain-language NOTAMs): closed runways or aerodromes and unserviceable navaids, then facility words. */
function categoryFromText(text: string): NotamCategory {
  if (/\b(RWY|AD)\b.*\b(CLSD|CLOSED)\b/i.test(text)) return "critical";
  if (/\b(ILS|VOR|NDB|DME)\b.*(\bU\/S\b|\bUNSERVICEABLE\b|\bNOT AVBL\b)/i.test(text))
    return "critical";
  return /\b(RWY|TWY|ILS|VOR|NDB|DME|OBST|CRANE|SNOWTAM)\b/i.test(text)
    ? "operational"
    : "informational";
}

/** A known subject: K is informational; a critical subject out of use is critical; a plain-language (XX) condition is read from the text. */
function fromQcode(qcode: string, text: string): NotamCategory {
  const subjectGroup = qcode.charAt(1);
  if (subjectGroup === CHECKLIST_SUBJECT) return "informational";
  if (!CRITICAL_GROUPS.has(subjectGroup) && !CRITICAL_SUBJECTS.has(qcode.slice(1, 3)))
    return "operational";
  const condition = qcode.slice(3, 5);
  if (condition === "XX") return categoryFromText(text) === "critical" ? "critical" : "operational";
  return isOutOfUse(qcode) ? "critical" : "operational";
}

interface CodedNotam {
  qcode?: string | null;
  text: string;
}

/** The Q-code given, else the one in the text's Q) line; null when there is none or its subject is plain language (XX). */
export function subjectQcode(notam: CodedNotam): string | null {
  const given = (notam.qcode ?? parseQLine(notam.text)?.qcode ?? "").toUpperCase();
  const qcode = /^[A-Z]{4}$/.test(given) ? `Q${given}` : given;
  return /^Q[A-Z]{4}$/.test(qcode) && qcode.slice(1, 3) !== "XX" ? qcode : null;
}

/**
 * critical: a runway, movement area, aerodrome, rescue service, fuel, ILS or navaid out of use; informational: checklists
 * and NOTAMs with no operational subject; operational: the rest. Uses the Q-code given, else the one
 * in the text's Q) line, else the text.
 */
export function notamCategory(notam: CodedNotam): NotamCategory {
  const qcode = subjectQcode(notam);
  return qcode === null ? categoryFromText(notam.text) : fromQcode(qcode, notam.text);
}
