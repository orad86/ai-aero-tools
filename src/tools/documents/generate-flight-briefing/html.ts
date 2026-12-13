// The briefing as one HTML document (formattedHtml): its own sections plus the documents of the
// other tools, embedded, and the ICAO flight plan form.

import { DESIGN_TOKENS, generateAlert, generateHtmlDocument } from "../../../utils/html-templates";
import { FLIGHT_PLAN_STYLES, flightPlanForm } from "../generate-flight-plan/html";
import type { ComputedSections } from "./compute";
import { embeddableHtml } from "./embed";
import { fuelBlock } from "./html-fuel";
import { oceanicBlock } from "./html-oceanic";
import {
  crewNotesBlock,
  flightIdentification,
  notComputed,
  notamBlock,
  routeSummary,
  section,
  weatherBlock,
} from "./html-sections";
import type { Briefing } from "./logic";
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
  .crew-notes.empty { min-height: 80px; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .two-col > * { min-width: 0; }
  .not-computed { background: ${colors.background.secondary}; border: 1px dashed ${colors.border.dark}; border-radius: 4px; padding: 10px; color: ${colors.text.muted}; }
  tr.bold td { font-weight: 700; }
  @media print { .section { page-break-inside: avoid; } }
${FLIGHT_PLAN_STYLES}
`;

const TITLES: Record<BriefingSection, string> = {
  flight_summary: "Flight identification",
  route_summary: "Route summary",
  nav_log: "Navigation log",
  weight_balance: "Weight and balance",
  fuel: "Fuel summary",
  oceanic: "Oceanic and diversions",
  weather: "Weather briefing (METAR / TAF)",
  weather_charts: "Weather charts",
  notams: "NOTAM briefing",
  crew_notes: "Crew briefing notes",
  flight_plan_form: "ICAO flight plan form",
};

/** An embedded document (given or computed), or nothing. */
const embed = (document: { formattedHtml: string } | null) =>
  document ? embeddableHtml(document.formattedHtml) : "";

function computedContent(
  name: "nav_log" | "weight_balance" | "weather_charts" | "fuel",
  input: GenerateFlightBriefingInput,
  computed: ComputedSections,
): string {
  switch (name) {
    case "nav_log":
      return embed(computed.navLog);
    case "weight_balance":
      return embed(computed.weightBalance);
    case "weather_charts":
      return embed(computed.weatherCharts);
    case "fuel":
      return fuelBlock(
        input.compliance,
        computed.navLog?.fuel ?? null,
        computed.navLog?.cruiseFuelFlowPph ?? null,
      );
  }
}

function sectionContent(
  name: BriefingSection,
  input: GenerateFlightBriefingInput,
  { result, computed }: Briefing,
): string {
  switch (name) {
    case "flight_summary":
      return flightIdentification(input.flight);
    case "route_summary":
      return routeSummary({
        ...result,
        flight: input.flight,
        totals: result.navLog?.totals ?? null,
      });
    case "weather":
      return weatherBlock(result.airports);
    case "notams":
      return notamBlock(result.airports);
    case "oceanic":
      return oceanicBlock(input);
    case "crew_notes":
      return crewNotesBlock(input.crewNotes);
    case "flight_plan_form":
      return flightPlanForm(input.flight, true);
    default:
      return computedContent(name, input, computed);
  }
}

export function briefingHtml(input: GenerateFlightBriefingInput, briefing: Briefing): string {
  const { flight } = input;
  const { result, computed } = briefing;
  const content = result.sections
    .map((name, index) => {
      const needs = computed.needs[name];
      const asks = result.missingData
        .filter((item) => item.section === name && !item.isRequired)
        .map((item) => `Not given: ${item.ask}.`);
      const check = generateAlert({
        title: "Check",
        items: [...(computed.sectionNotes[name] ?? []), ...asks],
        type: "warning",
      });
      const body = needs ? notComputed(needs) : check + sectionContent(name, input, briefing);
      return section(index + 1, TITLES[name], body);
    })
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
