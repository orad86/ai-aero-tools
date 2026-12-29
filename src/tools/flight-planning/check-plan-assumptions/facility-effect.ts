// What a NOTAM does to one runway, ILS or navaid, from its ICAO NOTAM Code (Doc 8126 / Doc 8400:
// letters 2-3 the subject, 4-5 the condition) and the facility its E) text names. Only a code can say
// "out of use"; plain language that reads like it is "limited", for the pilot to read.

import { isOutOfUse, subjectQcode } from "../../../utils/notam/notam-category";

/** out_of_use; limited: restricted, partly out, or unclear; mentioned: names it, without a limitation known here. */
export type FacilityEffect = "out_of_use" | "limited" | "mentioned";

export interface Facility {
  /** Location the runway or ILS belongs to. */
  icao: string;
  kind: "runway" | "ils" | "navaid";
  /** Two-digit runway designator, or navaid ident. */
  identifier: string;
}

export interface FacilityNotam {
  location: string | null;
  qcode: string | null;
  text: string;
}

/** Aerodrome and movement area: closed, they take every runway with them. */
const AERODROME_SUBJECTS = new Set(["FA", "MA"]);
const RUNWAY_SUBJECT = "MR";
/** ILS, localizer, glide path, ILS category I. The rest of group I (DME, markers, categories II and III) is a part of it. */
const ILS_SUBJECTS = new Set(["IC", "IL", "IG", "IS"]);
const DME_SUBJECT = "ND";

/** Conditions that restrict nothing: AF, AK, AL, AO, AX (checked, resumed, operative, shutdown cancelled), CC, CN, CO, CS (completed, cancelled, operating, installed), HX (birds), TT (AIP trigger). */
const NORMAL_CONDITIONS = new Set([
  "AF",
  "AK",
  "AL",
  "AO",
  "AX",
  "CC",
  "CN",
  "CO",
  "CS",
  "HX",
  "TT",
]);
const LIMITED = "LT";
/** Instrument approach procedure. */
const APPROACH_SUBJECT = "PI";
const PLAIN_LANGUAGE = "XX";

const DESIGNATORS = String.raw`\d{1,2}[LCR]?(?:\s*(?:\/|,|&|\bAND\b)\s*(?:RWY\s*)?\d{2}[LCR]?\b)*`;
const RUNWAYS = new RegExp(String.raw`\bR(?:WY|UNWAY)S?\s*(${DESIGNATORS})`, "g");
const CLOSED_RUNWAY = new RegExp(
  String.raw`\bR(?:WY|UNWAY)S?\s*${DESIGNATORS}\s+(?:IS\s+|WILL\s+BE\s+)?(?:CLSD|CLOSED)\b`,
);
const CLOSED_AERODROME = /\b(?:AD|AERODROME|AIRPORT)\s+(?:IS\s+|WILL\s+BE\s+)?(?:CLSD|CLOSED)\b/;
const UNUSABLE =
  /\bU\/S\b|\bUNSERVICEABLE\b|\bOUT OF SERVICE\b|\bNOT (?:AVBL|AVAILABLE|MNT|USABLE|AUTHORIZED)\b|\bPROCEDURE NA\b/;
/** A taxiway's sign or light, e.g. "TWY Y HLDG PSN SIGN FOR ILS". */
const TAXIWAY_ITEM = /^\s*TWY\b/;
const NAVAID_WORDS = /\b(?:VOR|NDB|DME|TACAN|VORTAC|NAVAID)\b/;
const MAIN_NAVAID = /\b(?:VOR|NDB|TACAN|VORTAC)\b/;

/** The E) item; the whole text when it has none. */
const bodyOf = (text: string): string => (text.split(/\bE\)/)[1] ?? text).toUpperCase();

/** "named", "possible" (the same number without L, C or R, or no runway given), or null for other runways. */
function runwayMatch(body: string, designator: string): "named" | "possible" | null {
  const names = [...body.matchAll(RUNWAYS)].flatMap(([, list = ""]) =>
    (list.match(/\d{1,2}[LCR]?/g) ?? []).map((name) =>
      /^\d(?!\d)/.test(name) ? `0${name}` : name,
    ),
  );
  if (names.length === 0) return "possible";
  if (names.includes(designator)) return "named";
  const number = designator.slice(0, 2);
  const isUnclear = names.some(
    (name) => name === number || (designator === number && name.startsWith(number)),
  );
  return isUnclear ? "possible" : null;
}

/** The effect of a coded condition; null for plain language (XX). */
function codedEffect(qcode: string): FacilityEffect | null {
  if (isOutOfUse(qcode)) return "out_of_use";
  const condition = qcode.slice(3, 5);
  if (condition === PLAIN_LANGUAGE) return null;
  return NORMAL_CONDITIONS.has(condition) ? "mentioned" : "limited";
}

interface ReadNotam {
  qcode: string | null;
  /** Letters 2-3 of the Q-code; "" without one. */
  subject: string;
  body: string;
}

/** Notices for the whole aerodrome (birds, works, permission needed) say little about one runway: only "closed" and "limited" count. */
function aerodromeEffect({ qcode, subject, body }: ReadNotam): FacilityEffect | null {
  if (qcode && !AERODROME_SUBJECTS.has(subject)) return null;
  if (qcode && isOutOfUse(qcode)) return "out_of_use";
  return qcode?.slice(3, 5) === LIMITED || CLOSED_AERODROME.test(body) ? "limited" : null;
}

/** A NOTAM on another subject that names the runway only mentions it. */
function runwayEffect(notam: ReadNotam, designator: string): FacilityEffect | null {
  const { qcode, subject, body } = notam;
  const match = runwayMatch(body, designator);
  if (match === null) return null;
  if (subject !== RUNWAY_SUBJECT) {
    if (!/\bR(?:WY|UNWAY)/.test(body)) return null;
    if (qcode) return "mentioned";
  }
  const coded = qcode ? codedEffect(qcode) : null;
  if (coded === "out_of_use") return match === "named" ? coded : "limited";
  return coded ?? (CLOSED_RUNWAY.test(body) ? "limited" : "mentioned");
}

/** An ILS approach that may not be flown leaves the ILS itself working, so it is never more than limited. */
function approachEffect({ qcode, body }: ReadNotam): FacilityEffect {
  const isRestricted = qcode !== null && (isOutOfUse(qcode) || qcode.slice(3, 5) === LIMITED);
  return isRestricted || UNUSABLE.test(body) ? "limited" : "mentioned";
}

const isIlsNotam = ({ qcode, subject, body }: ReadNotam): boolean =>
  qcode && subject !== APPROACH_SUBJECT
    ? subject.startsWith("I")
    : /\b(?:ILS|LOC|GP)\b/.test(body) && !TAXIWAY_ITEM.test(body);

/** An ILS is out with its localizer or glide path, or its runway. */
function ilsEffect(notam: ReadNotam, designator: string): FacilityEffect | null {
  if (!isIlsNotam(notam)) return runwayEffect(notam, designator);
  const { qcode, subject, body } = notam;
  const match = runwayMatch(body, designator);
  if (match === null) return null;
  if (!qcode || subject === APPROACH_SUBJECT) return approachEffect(notam);
  const coded = codedEffect(qcode);
  if (coded === "out_of_use")
    return match === "named" && ILS_SUBJECTS.has(subject) ? coded : "limited";
  return coded ?? (UNUSABLE.test(body) ? "limited" : "mentioned");
}

function navaidEffect({ qcode, subject, body }: ReadNotam, ident: string): FacilityEffect | null {
  if (!new RegExp(String.raw`\b${ident}\b`).test(body)) return null;
  const isNavaid = qcode ? subject.startsWith("N") : NAVAID_WORDS.test(body);
  if (!isNavaid) return null;
  const coded = qcode ? codedEffect(qcode) : null;
  if (coded === "out_of_use") {
    const isDmePart = subject === DME_SUBJECT && MAIN_NAVAID.test(body);
    return isDmePart ? "limited" : coded;
  }
  return coded ?? (UNUSABLE.test(body) ? "limited" : "mentioned");
}

/** Null when the NOTAM doesn't concern the facility. */
export function facilityEffect(notam: FacilityNotam, facility: Facility): FacilityEffect | null {
  const qcode = subjectQcode(notam);
  const read = { qcode, subject: qcode?.slice(1, 3) ?? "", body: bodyOf(notam.text) };
  if (facility.kind === "navaid") return navaidEffect(read, facility.identifier);
  if (notam.location !== null && notam.location !== facility.icao) return null;
  return (
    aerodromeEffect(read) ??
    (facility.kind === "ils"
      ? ilsEffect(read, facility.identifier)
      : runwayEffect(read, facility.identifier))
  );
}
