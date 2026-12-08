// The ICAO flight plan form (ICAO Doc 4444, Appendix 2) as HTML, laid out like the paper form: the
// addressee and originator block, each field in its own box (Field 9 split into number, type and
// wake category; Field 15 with its speed / level changes line), the Field 19 check boxes, and the
// filed-by / accepted-by block. flightPlanForm() is the table alone, which the briefing embeds;
// flightPlanHtml() is the complete document (formattedHtml).

import { escapeHtml } from "../../../utils/escape-xml";
import { DESIGN_TOKENS, generateHtmlDocument } from "../../../utils/html-templates";
import { composeField18 } from "../shared/field18";
import type { FlightInput } from "../shared/flight-schema";
import { cruiseSpeedCode, minutesToHhmm } from "../shared/icao-message";

const colors = DESIGN_TOKENS.colors;

export const FLIGHT_PLAN_STYLES = `
  .fpl-table { width: 100%; border-collapse: collapse; border: 2px solid ${colors.primary}; margin: 16px 0; table-layout: fixed; }
  .fpl-table td { border: 1px solid ${colors.border.dark}; padding: 3px 6px; vertical-align: top; text-align: left; }
  .fpl-table .header-row { background: ${colors.primary}; color: ${colors.text.inverse}; text-align: center; font-weight: bold; font-size: 12pt; }
  .fpl-table .field-num { background: ${colors.background.tertiary}; font-weight: bold; text-align: center; font-size: 10pt; color: ${colors.primary}; }
  .fpl-table .label { font-size: 7pt; color: ${colors.text.muted}; text-transform: uppercase; }
  .fpl-table .value { font-family: ${DESIGN_TOKENS.fonts.mono}; font-size: 10pt; font-weight: bold; min-height: 14px; color: ${colors.text.primary}; word-break: break-all; }
  .fpl-table .shaded { background: ${colors.background.secondary}; }
  .fpl-table .small-text { font-size: 7pt; color: ${colors.text.muted}; }
  .fpl-table .route-cell { min-height: 50px; }
  .fpl-table .section-title { background: ${colors.background.tertiary}; font-weight: bold; text-align: center; font-size: 9pt; color: ${colors.primary}; }
  .fpl-table .checkbox { display: inline-block; width: 12px; height: 12px; border: 1px solid ${colors.primary}; margin: 0 4px 0 8px; text-align: center; font-size: 9px; line-height: 10px; vertical-align: middle; border-radius: 2px; }
  .fpl-table .checkbox:first-child { margin-left: 0; }
  .fpl-table .checkbox.checked { background: ${colors.primary}; color: ${colors.text.inverse}; }
  .fpl-table .checkbox.checked::after { content: "✓"; }
`;

/** The form is a 20-column grid, as on paper. */
const COLUMNS = 20;

type Text = string | number | null | undefined;

const valueHtml = (value: Text) =>
  value === undefined || value === null || value === "" ? "&nbsp;" : escapeHtml(value);

/** A labelled box; `value` is plain text. */
function cell(label: string, value: Text, colspan: number): string {
  return `<td colspan="${String(colspan)}"><div class="label">${escapeHtml(label)}</div><div class="value">${valueHtml(value)}</div></td>`;
}

/** A Field 19 item with its marker, e.g. "E/ 0430"; the marker alone when the value is missing. */
const marked = (marker: string, value: Text) =>
  value === undefined || value === null || value === "" ? marker : `${marker} ${String(value)}`;

/** A labelled box holding markup we built (check boxes). */
function markupCell(label: string, markup: string, colspan: number): string {
  return `<td colspan="${String(colspan)}"><div class="label">${escapeHtml(label)}</div><div class="value">${markup}</div></td>`;
}

const fieldNumber = (label: string, rowspan = 1) =>
  `<td class="field-num"${rowspan > 1 ? ` rowspan="${String(rowspan)}"` : ""}>${escapeHtml(label)}</td>`;

const checkbox = (isChecked: boolean, label: string) =>
  `<span class="checkbox${isChecked ? " checked" : ""}"></span>${escapeHtml(label)}`;

/** Check boxes for a Field 19 item, labelled as on the form; the ones carried are ticked. */
function checkboxes(
  options: readonly (readonly [string, string])[],
  carried: readonly string[] = [],
) {
  return options.map(([value, label]) => checkbox(carried.includes(value), label)).join("");
}

function addressRows(): string {
  return `
  <tr class="shaded">${cell("Priority", "FF", 3)}${cell("Addressee(s)", undefined, 17)}</tr>
  <tr class="shaded">${cell("Filing time", undefined, 3)}${cell("Originator", undefined, 17)}</tr>
  <tr class="shaded">${cell("Specific identification of addressee(s) and/or originator", undefined, 20)}</tr>`;
}

function identityRows(flight: FlightInput): string {
  const count =
    flight.numberOfAircraft && flight.numberOfAircraft > 1 ? flight.numberOfAircraft : undefined;
  return `
  <tr>${fieldNumber("3")}${cell("Message type", "(FPL", 3)}${fieldNumber("7")}${cell("Aircraft identification", flight.aircraftId, 5)}${fieldNumber("8")}${cell("Flight rules", flight.flightRules, 3)}${cell("Type of flight", flight.flightType, 6)}</tr>
  <tr>${fieldNumber("9")}${cell("Number", count, 2)}${cell("Type of aircraft", flight.aircraftType, 3)}${cell("Wake turbulence cat.", flight.wakeTurbulence, 2)}${fieldNumber("10")}${cell("Equipment", flight.equipment, 5)}${cell("Surveillance", flight.surveillance, 6)}</tr>`;
}

function routeRows(flight: FlightInput): string {
  const eet = flight.totalEetMin === undefined ? undefined : minutesToHhmm(flight.totalEetMin);
  return `
  <tr>${fieldNumber("13")}${cell("Departure aerodrome", flight.departureIcao, 5)}${cell("Time", flight.offBlockTime, 14)}</tr>
  <tr>${fieldNumber("15", 2)}${cell("Cruising speed", cruiseSpeedCode(flight), 3)}${cell("Level", flight.cruiseLevel, 3)}<td colspan="13" rowspan="2" class="route-cell"><div class="label">Route</div><div class="value">${valueHtml(flight.routeString)}</div></td></tr>
  <tr><td colspan="6"><div class="small-text">← SPEED / LEVEL CHANGES</div></td></tr>
  <tr>${fieldNumber("16")}${cell("Destination aerodrome", flight.destinationIcao, 4)}${cell("Total EET", eet, 3)}${cell("Altn aerodrome", flight.alternateIcao, 4)}${cell("2nd altn aerodrome", flight.secondAlternateIcao, 4)}${cell("", undefined, 4)}</tr>
  <tr>${fieldNumber("18")}${cell("Other information", composeField18(flight), 19)}</tr>`;
}

const RADIOS = [
  ["UHF", "UHF"],
  ["VHF", "VHF"],
  ["ELT", "ELT"],
] as const;
const SURVIVAL = [
  ["polar", "POLAR"],
  ["desert", "DESERT"],
  ["maritime", "MARITIME"],
  ["jungle", "JUNGLE"],
] as const;
const JACKETS = [
  ["light", "LIGHT"],
  ["fluorescent", "FLUORES"],
  ["uhf", "UHF"],
  ["vhf", "VHF"],
] as const;

function dinghiesMarkup(flight: FlightInput): string {
  const dinghies = flight.supplementary?.dinghies;
  return [
    `NUMBER ${valueHtml(dinghies?.count)}`,
    `CAPACITY ${valueHtml(dinghies?.capacity)}`,
    checkbox(dinghies?.isCovered === true, "COVER"),
    `COLOUR ${valueHtml(dinghies?.color)}`,
  ].join(" ");
}

function supplementaryRows(flight: FlightInput): string {
  const sup = flight.supplementary;
  const endurance = sup?.enduranceMin === undefined ? undefined : minutesToHhmm(sup.enduranceMin);
  return `
  <tr><td colspan="${String(COLUMNS)}" class="section-title">SUPPLEMENTARY INFORMATION (NOT TO BE TRANSMITTED IN FPL MESSAGES)</td></tr>
  <tr>${fieldNumber("19", 4)}${cell("Endurance", marked("E/", endurance), 4)}${cell("Persons on board", marked("P/", sup?.personsOnBoard), 4)}${markupCell("Emergency radio", checkboxes(RADIOS, sup?.emergencyRadios), 11)}</tr>
  <tr>${markupCell("Survival equipment", checkboxes(SURVIVAL, sup?.survivalEquipment), 19)}</tr>
  <tr>${markupCell("Jackets", checkboxes(JACKETS, sup?.lifeJackets), 8)}${markupCell("Dinghies", dinghiesMarkup(flight), 11)}</tr>
  <tr>${cell("Aircraft colour and markings", marked("A/", sup?.aircraftColorAndMarkings), 19)}</tr>
  <tr>${fieldNumber("")}${cell("Remarks", marked("N/", sup?.remarks), 19)}</tr>
  <tr>${fieldNumber("C")}${cell("Pilot-in-command", sup?.pilotInCommand, 19)}</tr>`;
}

function acceptanceRows(): string {
  return `
  <tr class="shaded">${cell("Filed by", undefined, 10)}<td colspan="10"><div class="label">Accepted by</div><div class="value">&nbsp;</div><div class="label" style="margin-top: 10px;">Time</div><div class="value">&nbsp;</div></td></tr>
  <tr><td colspan="${String(COLUMNS)}" style="height: 30px;"><div class="label">Space reserved for additional requirements</div></td></tr>`;
}

/** The form as a table, for embedding (styles in FLIGHT_PLAN_STYLES). */
export function flightPlanForm(flight: FlightInput, includeSupplementary: boolean): string {
  const widths = `<colgroup>${'<col style="width: 5%">'.repeat(COLUMNS)}</colgroup>`;
  return `
<table class="fpl-table">
  ${widths}
  <tr><td colspan="${String(COLUMNS)}" class="header-row">FLIGHT PLAN</td></tr>
  ${addressRows()}
  ${identityRows(flight)}
  ${routeRows(flight)}
  ${includeSupplementary ? supplementaryRows(flight) : ""}
  ${acceptanceRows()}
</table>`;
}

/** The complete flight plan document. */
export function flightPlanHtml(flight: FlightInput, includeSupplementary: boolean): string {
  return generateHtmlDocument({
    title: "ICAO Flight Plan",
    subtitle: `${flight.departureIcao} → ${flight.destinationIcao}`,
    meta: `Aircraft: ${flight.aircraftId} | Type: ${flight.aircraftType}`,
    content: flightPlanForm(flight, includeSupplementary),
    documentType: "flight-plan",
    additionalStyles: FLIGHT_PLAN_STYLES,
    disclaimer:
      "For planning only. Not filed: file the flight plan with the ATS reporting office or an approved filing service.",
  });
}
