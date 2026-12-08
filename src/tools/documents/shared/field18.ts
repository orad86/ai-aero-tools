// ICAO flight plan Field 18 (other information): split into indicator/text items, add DOF/ and REG/
// from the flight, and put the items in the order ICAO Doc 4444 (PANS-ATM), Appendix 2 lists them.

/** Field 18 indicators, in the order of ICAO Doc 4444, Appendix 2. */
export const FIELD_18_INDICATORS = [
  "STS",
  "PBN",
  "NAV",
  "COM",
  "DAT",
  "SUR",
  "DEP",
  "DEST",
  "DOF",
  "REG",
  "EET",
  "SEL",
  "TYP",
  "CODE",
  "DLE",
  "OPR",
  "ORGN",
  "PER",
  "ALTN",
  "RALT",
  "TALT",
  "RIF",
  "RMK",
] as const;

export type Field18Indicator = (typeof FIELD_18_INDICATORS)[number];

export interface Field18Item {
  indicator: Field18Indicator;
  text: string;
}

const INDICATOR_START = new RegExp(`(?:^|\\s)(${FIELD_18_INDICATORS.join("|")})/`, "g");

/** True when the text begins with a Field 18 indicator, e.g. "PBN/B2 RMK/TRAINING". */
export function startsWithIndicator(text: string): boolean {
  return new RegExp(`^(${FIELD_18_INDICATORS.join("|")})/`).test(text);
}

/** The items of a Field 18 text. Only known indicators start an item, so "RMK/CALL ABC/1" stays one item. */
export function parseField18(text: string): Field18Item[] {
  const starts = [...text.matchAll(INDICATOR_START)];
  return starts.map((match, index) => {
    const indicator = match[1] as Field18Indicator;
    const textStart = match.index + match[0].length;
    const next = starts[index + 1];
    const textEnd = next?.index ?? text.length;
    return { indicator, text: text.slice(textStart, textEnd).trim() };
  });
}

/** Date of flight as Field 18 writes it: YYMMDD. */
export function dofText(flightDate: string): string {
  return flightDate.slice(2).replace(/-/g, "");
}

export interface Field18Source {
  aircraftId: string;
  otherInformation?: string;
  flightDate?: string;
  registration?: string;
}

/**
 * Field 18 for the flight: the caller's items, plus DOF/ from flightDate and REG/ from the
 * registration when it differs from the aircraft identification (Doc 4444, Appendix 2), in ICAO
 * order. "0" when there is nothing to say.
 */
export function composeField18(flight: Field18Source): string {
  const items = parseField18(flight.otherInformation ?? "");
  const has = (indicator: Field18Indicator) => items.some((item) => item.indicator === indicator);
  if (flight.flightDate && !has("DOF"))
    items.push({ indicator: "DOF", text: dofText(flight.flightDate) });
  const registration = flight.registration?.replace(/-/g, "");
  if (registration && registration !== flight.aircraftId && !has("REG"))
    items.push({ indicator: "REG", text: registration });
  const rank = (item: Field18Item) => FIELD_18_INDICATORS.indexOf(item.indicator);
  items.sort((first, second) => rank(first) - rank(second));
  return items.length > 0 ? items.map((item) => `${item.indicator}/${item.text}`).join(" ") : "0";
}
