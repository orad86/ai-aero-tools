// The General Declaration (ICAO Annex 9, Appendix 1) as a complete HTML document (formattedHtml).

import { escapeHtml } from "../../../utils/escape-xml";
import { DESIGN_TOKENS, generateAlert, generateHtmlDocument } from "../../../utils/html-templates";
import type { GeneralDeclarationResult } from "./logic";

type Result = GeneralDeclarationResult;
const colors = DESIGN_TOKENS.colors;

const STYLES = `
  .gendec { width: 100%; border-collapse: collapse; border: 2px solid ${colors.primary}; margin: 16px 0; }
  .gendec td, .gendec th { border: 1px solid ${colors.border.dark}; padding: 6px 8px; vertical-align: top; text-align: left; font-size: 9pt; }
  .gendec .header-row { background: ${colors.primary}; color: ${colors.text.inverse}; text-align: center; font-weight: bold; font-size: 13pt; }
  .gendec .section-title { background: ${colors.background.tertiary}; font-weight: bold; text-align: center; color: ${colors.primary}; text-transform: uppercase; }
  .gendec .label { font-size: 7pt; color: ${colors.text.muted}; text-transform: uppercase; }
  .gendec .value { font-family: ${DESIGN_TOKENS.fonts.mono}; font-size: 10pt; font-weight: bold; white-space: pre-wrap; }
  .gendec th { background: ${colors.secondary}; color: ${colors.text.inverse}; font-size: 7.5pt; text-transform: uppercase; }
  .gendec .declaration { font-style: italic; background: ${colors.background.secondary}; }
  .gendec .signature { border-bottom: 1px solid ${colors.text.primary}; min-height: 36px; margin-top: 12px; }
`;

const POSITIONS: Record<Result["crew"][number]["position"], string> = {
  PIC: "Pilot-in-command",
  SIC: "Second-in-command",
  FO: "First officer",
  FA: "Flight attendant",
  FE: "Flight engineer",
  other: "Other",
};

/** Annex 9, Appendix 1, the declaration above the signature. */
const DECLARATION =
  "I declare that all statements and particulars contained in this General Declaration, and in any supplementary forms required to be presented with this General Declaration, are complete, exact and true to the best of my knowledge and that all through passengers will continue/have continued on the flight.";

function cell(label: string, value: string | number | null, colspan: number): string {
  const text = value === null || value === "" ? "—" : escapeHtml(value);
  return `<td colspan="${String(colspan)}"><div class="label">${escapeHtml(label)}</div><div class="value">${text}</div></td>`;
}

const title = (text: string) =>
  `<tr><td colspan="6" class="section-title">${escapeHtml(text)}</td></tr>`;

const timeOf = (iso: string | null) =>
  iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : null;

function flightRows(result: Result): string {
  const { route } = result;
  const arrivalLabel = route.isArrivalTimeEstimated ? "Arrival (estimated)" : "Arrival";
  return `
  <tr>${cell("Owner or operator", result.operator.name, 3)}${cell("Operator address", result.operator.address, 3)}</tr>
  <tr>${cell("Marks of nationality and registration", result.aircraft.registration, 2)}${cell("Flight no.", result.flightNumber, 2)}${cell("Date", result.flightDate, 2)}</tr>
  <tr>${cell("Departure from (place)", route.departureIcao, 2)}${cell("Off-block", timeOf(route.offBlockTimeUtc), 1)}${cell("Arrival at (place)", route.destinationIcao, 2)}${cell(arrivalLabel, timeOf(route.arrivalTimeUtc), 1)}</tr>
  ${route.placesInRoute.length > 0 ? `<tr>${cell("Places in route", route.placesInRoute.join(" → "), 6)}</tr>` : ""}`;
}

function crewRows(result: Result): string {
  const rows = result.crew
    .map(
      (member, index) =>
        `<tr><td>${String(index + 1)}</td><td>${escapeHtml(member.surname.toUpperCase())}</td><td>${escapeHtml(member.givenNames)}</td>` +
        `<td>${escapeHtml(member.nationality)}</td><td>${escapeHtml(POSITIONS[member.position])}</td>` +
        `<td>${escapeHtml(member.licenseNumber ?? member.passportNumber ?? "—")}</td></tr>`,
    )
    .join("");
  return `${title(`Crew (total ${String(result.crewCount)})`)}
  <tr><th>#</th><th>Surname</th><th>Given names</th><th>Nationality</th><th>Position</th><th>Licence / passport no.</th></tr>${rows}`;
}

function passengerRows(result: Result): string {
  const counts = result.passengers;
  const manifest = result.passengerManifest
    .map(
      (passenger, index) =>
        `<tr><td>${String(index + 1)}</td><td colspan="2">${escapeHtml(passenger.name)}</td><td>${escapeHtml(passenger.nationality)}</td>` +
        `<td colspan="2">${escapeHtml(passenger.passportNumber ?? "—")}</td></tr>`,
    )
    .join("");
  return `${title("Number of passengers on this stage")}
  <tr>${cell("Total on board", counts.totalOnBoard, 1)}${cell("Embarking here", counts.embarkingHere, 2)}${cell("Through on same flight", counts.throughOnSameFlight, 1)}${cell("Disembarking here", counts.disembarkingHere, 2)}</tr>
  ${manifest ? `${title("Passenger manifest")}<tr><th>#</th><th colspan="2">Name</th><th>Nationality</th><th colspan="2">Passport no.</th></tr>${manifest}` : ""}`;
}

function healthRows({ health, cargo }: Result): string {
  const illness = health.hasIllnessOnBoard ? `YES: ${health.illnessDetails ?? ""}` : "NO";
  const treatment = health.disinsection?.isPerformed
    ? `PERFORMED: ${health.disinsection.date ?? ""} ${health.disinsection.method ?? ""}`
    : health.disinsection
      ? "NOT PERFORMED"
      : null;
  return `${title("Cargo declaration")}
  <tr>${cell("Nature of cargo", cargo.nature, 4)}${cell("Quantity", cargo.quantity ?? null, 2)}</tr>
  ${title("Declaration of health")}
  <tr>${cell("Persons on board with illnesses (other than airsickness or the effects of accidents) who may have a communicable disease", illness, 6)}</tr>
  <tr>${cell("Other conditions on board which may lead to the spread of disease", health.otherHealthConditions ?? null, 6)}</tr>
  <tr>${cell("Disinsecting or other sanitary treatment during the flight (or within the preceding 30 days)", treatment, 6)}</tr>`;
}

function signatureCell(label: string, name: string | null): string {
  return `<td colspan="3"><div class="label">${escapeHtml(label)}</div><div class="value">${escapeHtml(name ?? "—")}</div><div class="signature"></div></td>`;
}

function signatureRows(result: Result): string {
  const pic = result.crew.find((member) => member.position === "PIC");
  const picName = pic ? `${pic.surname.toUpperCase()}, ${pic.givenNames}` : null;
  return `
  ${result.remarks ? `${title("Remarks")}<tr>${cell("", result.remarks, 6)}</tr>` : ""}
  <tr><td colspan="6" class="declaration">${escapeHtml(DECLARATION)}</td></tr>
  <tr>${signatureCell("Signature of authorized agent", result.authorizedAgentName)}${signatureCell("Signature of pilot-in-command", picName)}</tr>`;
}

export function generalDeclarationHtml(result: Result): string {
  const content = `
  ${generateAlert({ title: "Check before signing", items: result.notes, type: "warning" })}
  <table class="gendec">
    <tr><td colspan="6" class="header-row">GENERAL DECLARATION (${result.direction === "outward" ? "OUTWARD" : "INWARD"})</td></tr>
    ${flightRows(result)}
    ${crewRows(result)}
    ${passengerRows(result)}
    ${healthRows(result)}
    ${signatureRows(result)}
  </table>`;
  return generateHtmlDocument({
    title: "General Declaration",
    subtitle: `${result.route.departureIcao} → ${result.route.destinationIcao}`,
    meta: `Aircraft: ${result.aircraft.registration} | Flight: ${result.flightNumber} | Date: ${result.flightDate}`,
    content,
    documentType: "general",
    additionalStyles: STYLES,
    disclaimer:
      "Layout after ICAO Annex 9 (Facilitation), Appendix 1. The pilot-in-command or an authorized agent signs it before presentation.",
  });
}
