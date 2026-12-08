// The ICAO flight plan form (ICAO Doc 4444, Appendix 2) as HTML. flightPlanForm() is the table alone,
// which the briefing embeds; flightPlanHtml() is the complete document (formattedHtml).

import { escapeHtml } from "../../../utils/escape-xml";
import { DESIGN_TOKENS, generateHtmlDocument } from "../../../utils/html-templates";
import { composeField18 } from "../shared/field18";
import type { FlightInput } from "../shared/flight-schema";
import { cruiseSpeedCode, field9, minutesToHhmm } from "../shared/icao-message";

const colors = DESIGN_TOKENS.colors;

export const FLIGHT_PLAN_STYLES = `
  .fpl-table { width: 100%; border-collapse: collapse; border: 2px solid ${colors.primary}; margin: 16px 0; }
  .fpl-table td { border: 1px solid ${colors.border.dark}; padding: 3px 6px; vertical-align: top; text-align: left; }
  .fpl-table .header-row { background: ${colors.primary}; color: ${colors.text.inverse}; text-align: center; font-weight: bold; font-size: 12pt; }
  .fpl-table .field-num { background: ${colors.background.tertiary}; font-weight: bold; text-align: center; width: 25px; color: ${colors.primary}; }
  .fpl-table .label { font-size: 7pt; color: ${colors.text.muted}; text-transform: uppercase; }
  .fpl-table .value { font-family: ${DESIGN_TOKENS.fonts.mono}; font-size: 10pt; font-weight: bold; min-height: 14px; word-break: break-all; }
  .fpl-table .section-title { background: ${colors.background.tertiary}; font-weight: bold; text-align: center; font-size: 9pt; color: ${colors.primary}; }
  .fpl-table .box { display: inline-block; min-width: 14px; padding: 0 3px; margin-right: 6px; border: 1px solid ${colors.primary}; border-radius: 2px; text-align: center; }
  .fpl-table .box.on { background: ${colors.primary}; color: ${colors.text.inverse}; }
`;

/** One labelled cell; `value` is plain text. */
function cell(label: string, value: string | number | undefined, colspan: number): string {
  const text = value === undefined || value === "" ? "&nbsp;" : escapeHtml(value);
  return `<td colspan="${String(colspan)}"><div class="label">${escapeHtml(label)}</div><div class="value">${text}</div></td>`;
}

const fieldNumber = (label: string, rowspan = 1) =>
  `<td class="field-num" rowspan="${String(rowspan)}">${escapeHtml(label)}</td>`;

/** Check boxes for a Field 19 item: the ones carried are filled. */
function boxes(options: readonly string[], carried: readonly string[] | undefined): string {
  return options
    .map(
      (option) =>
        `<span class="box${carried?.includes(option) ? " on" : ""}">${escapeHtml(option.toUpperCase())}</span>`,
    )
    .join("");
}

function boxCell(label: string, content: string, colspan: number): string {
  return `<td colspan="${String(colspan)}"><div class="label">${escapeHtml(label)}</div><div class="value">${content}</div></td>`;
}

function mainRows(flight: FlightInput): string {
  const alternates = [flight.alternateIcao, flight.secondAlternateIcao];
  return `
  <tr>${fieldNumber("7")}${cell("Aircraft identification", flight.aircraftId, 7)}${fieldNumber("8")}${cell("Flight rules", flight.flightRules, 4)}${cell("Type of flight", flight.flightType, 6)}</tr>
  <tr>${fieldNumber("9")}${cell("Number, type / wake turbulence cat.", field9(flight), 7)}${fieldNumber("10")}${cell("Equipment", flight.equipment, 5)}${cell("Surveillance", flight.surveillance, 5)}</tr>
  <tr>${fieldNumber("13")}${cell("Departure aerodrome", flight.departureIcao, 8)}${cell("Time", flight.offBlockTime, 10)}</tr>
  <tr>${fieldNumber("15")}${cell("Cruising speed", cruiseSpeedCode(flight) ?? undefined, 4)}${cell("Level", flight.cruiseLevel, 4)}${cell("Route", flight.routeString, 10)}</tr>
  <tr>${fieldNumber("16")}${cell("Destination aerodrome", flight.destinationIcao, 5)}${cell("Total EET", flight.totalEetMin === undefined ? undefined : minutesToHhmm(flight.totalEetMin), 4)}${cell("Altn aerodrome", alternates[0], 4)}${cell("2nd altn aerodrome", alternates[1], 5)}</tr>
  <tr>${fieldNumber("18")}${cell("Other information", composeField18(flight), 18)}</tr>`;
}

function dinghyText(flight: FlightInput): string | undefined {
  const dinghies = flight.supplementary?.dinghies;
  if (!dinghies) return undefined;
  return `${String(dinghies.count)} / ${String(dinghies.capacity)} persons / ${dinghies.isCovered ? "covered" : "not covered"} / ${dinghies.color}`;
}

function supplementaryRows(flight: FlightInput): string {
  const sup = flight.supplementary;
  const endurance = sup?.enduranceMin === undefined ? undefined : minutesToHhmm(sup.enduranceMin);
  return `
  <tr><td colspan="19" class="section-title">Supplementary information (not to be transmitted in FPL messages)</td></tr>
  <tr>${fieldNumber("19", 5)}${cell("Endurance (E/)", endurance, 5)}${cell("Persons on board (P/)", sup?.personsOnBoard, 5)}${boxCell("Emergency radio (R/)", boxes(["UHF", "VHF", "ELT"], sup?.emergencyRadios), 8)}</tr>
  <tr>${boxCell("Survival equipment (S/)", boxes(["polar", "desert", "maritime", "jungle"], sup?.survivalEquipment), 9)}${boxCell("Jackets (J/)", boxes(["light", "fluorescent", "uhf", "vhf"], sup?.lifeJackets), 9)}</tr>
  <tr>${cell("Dinghies (D/): number / capacity / cover / colour", dinghyText(flight), 18)}</tr>
  <tr>${cell("Aircraft colour and markings (A/)", sup?.aircraftColorAndMarkings, 9)}${cell("Remarks (N/)", sup?.remarks, 9)}</tr>
  <tr>${cell("Pilot-in-command (C/)", sup?.pilotInCommand, 18)}</tr>`;
}

/** The form as a table, for embedding (styles in FLIGHT_PLAN_STYLES). */
export function flightPlanForm(flight: FlightInput, includeSupplementary: boolean): string {
  return `
<table class="fpl-table">
  <tr><td colspan="19" class="header-row">FLIGHT PLAN</td></tr>
  <tr>${fieldNumber("3")}${cell("Message type", "(FPL", 18)}</tr>
  ${mainRows(flight)}
  ${includeSupplementary ? supplementaryRows(flight) : ""}
  <tr>${cell("Filed by", undefined, 10)}${cell("Accepted by / time", undefined, 9)}</tr>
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
