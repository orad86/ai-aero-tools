// The briefing as one HTML document (formattedHtml): its own sections plus the documents of the
// other tools, embedded, and the ICAO flight plan form.

import { DESIGN_TOKENS, generateHtmlDocument } from "../../../utils/html-templates";
import { FLIGHT_PLAN_STYLES, flightPlanForm } from "../generate-flight-plan/html";
import { embeddableHtml } from "./embed";
import {
  crewNotesBlock,
  flightSummary,
  fuelBlock,
  notamBlock,
  section,
  weatherBlock,
} from "./html-sections";
import type { BriefingResult } from "./logic";
import type { BriefingSection, GenerateFlightBriefingInput } from "./schema";

const colors = DESIGN_TOKENS.colors;

const STYLES = `
  .section { border: 1px solid ${colors.border.medium}; border-radius: 6px; margin-bottom: 16px; overflow: hidden; }
  .section-header { background: ${colors.secondary}; color: ${colors.text.inverse}; padding: 8px 12px; font-weight: 600; }
  .section-content { padding: 12px; overflow-x: auto; }
  .subsection { margin-bottom: 12px; }
  .subsection-title { font-weight: 600; color: ${colors.secondary}; border-bottom: 1px solid ${colors.border.light}; margin-bottom: 6px; }
  .data-row { display: flex; flex-wrap: wrap; gap: 16px; margin: 8px 0; }
  .data-item { min-width: 110px; }
  .data-label { font-size: 8pt; color: ${colors.text.muted}; text-transform: uppercase; }
  .data-value { font-weight: 600; }
  .mono-box { background: ${colors.background.secondary}; border: 1px solid ${colors.border.light}; border-radius: 4px; padding: 8px; margin: 6px 0; font-family: ${DESIGN_TOKENS.fonts.mono}; font-size: 9pt; white-space: pre-wrap; word-break: break-word; }
  .muted { color: ${colors.text.muted}; font-size: 9pt; }
  .notam { padding: 6px 10px; margin: 4px 0; font-size: 9pt; white-space: pre-wrap; border-left: 4px solid ${colors.border.dark}; background: ${colors.background.secondary}; }
  .notam.critical { border-left-color: ${colors.danger}; background: #fef2f2; }
  .notam.operational { border-left-color: ${colors.warning}; background: #fffbeb; }
  .crew-notes { background: #fffef0; border: 1px solid ${colors.warning}; border-radius: 4px; padding: 10px; white-space: pre-wrap; }
  tr.bold td { font-weight: 700; }
  @media print { .section { page-break-inside: avoid; } }
${FLIGHT_PLAN_STYLES}
`;

const TITLES: Record<BriefingSection, string> = {
  flight_summary: "Flight summary",
  weather: "Weather (METAR / TAF)",
  notams: "NOTAMs",
  nav_log: "Navigation log",
  fuel: "Fuel",
  weight_balance: "Weight and balance",
  weather_charts: "Weather charts",
  crew_notes: "Crew notes",
  flight_plan_form: "ICAO flight plan form",
};

/** An embedded document, or nothing when it was not passed. */
const embed = (document: { formattedHtml: string } | undefined) =>
  document ? embeddableHtml(document.formattedHtml) : "";

function sectionContent(
  name: BriefingSection,
  input: GenerateFlightBriefingInput,
  result: BriefingResult,
): string {
  switch (name) {
    case "flight_summary":
      return flightSummary(input.flight, result.icaoMessage, result.missingFields);
    case "weather":
      return weatherBlock(result.airports);
    case "notams":
      return notamBlock(result.airports);
    case "nav_log":
      return embed(input.navLog);
    case "fuel":
      return fuelBlock(input.compliance, input.navLog);
    case "weight_balance":
      return embed(input.weightBalance);
    case "weather_charts":
      return embed(input.weatherCharts);
    case "crew_notes":
      return crewNotesBlock(input.crewNotes);
    case "flight_plan_form":
      return flightPlanForm(input.flight, true);
  }
}

export function briefingHtml(input: GenerateFlightBriefingInput, result: BriefingResult): string {
  const { flight } = input;
  const content = result.sections
    .map((name, index) => section(index + 1, TITLES[name], sectionContent(name, input, result)))
    .join("");
  return generateHtmlDocument({
    title: "Flight Briefing",
    subtitle: `${flight.departureIcao} → ${flight.destinationIcao}`,
    meta: `${flight.aircraftId} | ${flight.aircraftType} | ${result.generatedAtUtc.slice(0, 16).replace("T", " ")} UTC`,
    content,
    documentType: "flight-briefing",
    additionalStyles: STYLES,
    disclaimer:
      "For planning only. Weather and NOTAMs were current when generated; obtain an official briefing before flight.",
  });
}
