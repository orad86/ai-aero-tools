// The briefing's own sections: flight summary, weather, NOTAMs, fuel and crew notes. Every value
// from the caller or an upstream source goes through escapeHtml.

import { escapeHtml } from "../../../utils/escape-xml";
import { generateAlert, generateStatusBadge } from "../../../utils/html-templates";
import type { FlightInput } from "../shared/flight-schema";
import { cruiseSpeedCode, minutesToHhmm } from "../shared/icao-message";
import type { BriefingAirport, BriefingNotam } from "./airports";
import type { BriefingCompliance, BriefingNavLog } from "./schema";

/** Informational NOTAMs shown per airport; critical and operational ones are always shown in full. */
export const MAX_INFORMATIONAL_NOTAMS = 20;

const ROLE_LABELS: Record<BriefingAirport["role"], string> = {
  departure: "Departure",
  destination: "Destination",
  alternate: "Alternate",
  second_alternate: "Second alternate",
};

const RULES: Record<FlightInput["flightRules"], string> = {
  I: "IFR",
  V: "VFR",
  Y: "IFR then VFR",
  Z: "VFR then IFR",
};

export function section(number: number, title: string, content: string): string {
  return `
<div class="section">
  <div class="section-header">${String(number)}. ${escapeHtml(title)}</div>
  <div class="section-content">${content}</div>
</div>`;
}

const item = (label: string, value: string | number | null | undefined) =>
  `<div class="data-item"><div class="data-label">${escapeHtml(label)}</div><div class="data-value">${escapeHtml(value ?? "—")}</div></div>`;

const airportTitle = (airport: BriefingAirport) =>
  `${ROLE_LABELS[airport.role]}: ${airport.icao}${airport.name ? ` (${airport.name})` : ""}`;

export function flightSummary(
  flight: FlightInput,
  icaoMessage: string | null,
  missingFields: string[],
): string {
  const eet = flight.totalEetMin === undefined ? null : minutesToHhmm(flight.totalEetMin);
  const message = icaoMessage
    ? `<div class="mono-box">${escapeHtml(icaoMessage)}</div>`
    : `<p class="muted">No ICAO message: missing ${escapeHtml(missingFields.join(", "))}.</p>`;
  return `
  <div class="data-row">
    ${item("Aircraft", flight.aircraftId)}${item("Type", flight.aircraftType)}${item("Registration", flight.registration)}
    ${item("Flight rules", RULES[flight.flightRules])}${item("Date (UTC)", flight.flightDate)}${item("Off-block (UTC)", flight.offBlockTime)}
  </div>
  <div class="data-row">
    ${item("From", flight.departureIcao)}${item("To", flight.destinationIcao)}${item("Total EET", eet)}
    ${item("Alternates", [flight.alternateIcao, flight.secondAlternateIcao].filter(Boolean).join(" ") || null)}
    ${item("Cruise", [cruiseSpeedCode(flight), flight.cruiseLevel].filter(Boolean).join(" ") || null)}${item("Pilot-in-command", flight.supplementary?.pilotInCommand)}
  </div>
  <div class="mono-box">${escapeHtml(flight.routeString ?? "Route not given")}</div>
  ${message}`;
}

/** The airport's notes (failed fetches, incomplete lists) that apply to a section. */
function airportNotes(airport: BriefingAirport, pattern: RegExp): string {
  const items = airport.notes.filter((note) => pattern.test(note));
  return generateAlert({ title: "Check", items, type: "warning" });
}

function report(label: string, text: string | null): string {
  return text
    ? `<div class="data-label">${escapeHtml(label)}</div><div class="mono-box">${escapeHtml(text)}</div>`
    : `<p class="muted">No ${escapeHtml(label)}.</p>`;
}

export function weatherBlock(airports: readonly BriefingAirport[]): string {
  return airports
    .map((airport) => {
      const weather = airport.weather;
      const source =
        weather?.source === "fetched"
          ? "aviationweather.gov"
          : weather?.source === "given"
            ? "as given"
            : null;
      return `
  <div class="subsection">
    <div class="subsection-title">${escapeHtml(airportTitle(airport))}${source ? ` <span class="muted">(${escapeHtml(source)})</span>` : ""}</div>
    ${airportNotes(airport, /^METAR\/TAF/)}
    ${report("METAR", weather?.metar ?? null)}${report("TAF", weather?.taf ?? null)}
  </div>`;
    })
    .join("");
}

const notamBox = (notam: BriefingNotam) =>
  `<div class="notam ${notam.category}">${escapeHtml(notam.text)}</div>`;

function emptyNotamList(notams: BriefingAirport["notams"]): string {
  const source = escapeHtml(notams?.source ?? "");
  return notams?.isPossiblyIncomplete
    ? `<p class="muted">No NOTAMs found (${source}); the list may be incomplete.</p>`
    : `<p class="muted">No NOTAMs in force (${source}).</p>`;
}

function notamList(airport: BriefingAirport): string {
  const list = airport.notams?.notams;
  if (!list) return `<p class="muted">NOTAMs not available.</p>`;
  if (list.length === 0) return emptyNotamList(airport.notams);
  const byCategory = (category: BriefingNotam["category"]) =>
    list.filter((notam) => notam.category === category);
  const informational = byCategory("informational");
  const hidden = informational.length - MAX_INFORMATIONAL_NOTAMS;
  return [
    ...byCategory("critical").map(notamBox),
    ...byCategory("operational").map(notamBox),
    ...informational.slice(0, MAX_INFORMATIONAL_NOTAMS).map(notamBox),
    hidden > 0 ? `<p class="muted">${String(hidden)} more informational NOTAMs not shown.</p>` : "",
    `<p class="muted">Source: ${escapeHtml(airport.notams?.source ?? "")}</p>`,
  ].join("");
}

export function notamBlock(airports: readonly BriefingAirport[]): string {
  return airports
    .map(
      (airport) => `
  <div class="subsection">
    <div class="subsection-title">${escapeHtml(airportTitle(airport))}</div>
    ${airportNotes(airport, /NOTAM/)}
    ${notamList(airport)}
  </div>`,
    )
    .join("");
}

const lbsText = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : `${String(Math.round(value))} lbs`;

const fuelRow = (label: string, value: number | null | undefined, isBold = false) =>
  value === null || value === undefined
    ? ""
    : `<tr${isBold ? ' class="bold"' : ""}><td>${escapeHtml(label)}</td><td class="num">${escapeHtml(lbsText(value))}</td></tr>`;

function complianceBanner(compliance: BriefingCompliance): string {
  const failed = compliance.checks
    .filter((check) => check.status === "fail")
    .map(
      (check) =>
        `${check.regulation ?? "Check"}: ${check.details ?? check.description ?? "not met"}`,
    );
  return compliance.isCompliant
    ? generateStatusBadge("COMPLIANT (check_flight_compliance)", "success")
    : generateAlert({
        title: "NOT COMPLIANT",
        items: failed.length > 0 ? failed : ["See check_flight_compliance checks."],
        type: "danger",
      });
}

function complianceFuel(compliance: BriefingCompliance): string {
  const fuel = compliance.fuel;
  const reserve =
    fuel?.reserveMin === undefined
      ? "Final reserve"
      : `Final reserve (${String(fuel.reserveMin)} min)`;
  const rows = fuel
    ? [
        fuelRow("Trip", fuel.tripLbs),
        fuelRow("Contingency", fuel.contingencyLbs),
        fuelRow("Alternate", fuel.alternateLbs),
        fuelRow("Holding", fuel.holdingLbs),
        fuelRow(reserve, fuel.reserveLbs),
        fuelRow("Minimum required", fuel.totalLbs, true),
        compliance.fuelDeficitLbs ? fuelRow("Deficit", compliance.fuelDeficitLbs, true) : "",
      ].join("")
    : "";
  return `${complianceBanner(compliance)}
  ${rows ? `<table>${rows}</table>` : ""}
  ${generateAlert({ title: "Warnings", items: compliance.warnings, type: "warning" })}`;
}

function navLogFuel(fuel: NonNullable<BriefingNavLog["fuel"]>): string {
  const extra = fuel.extraLbs;
  return `<table>
    ${fuelRow("Trip", fuel.tripLbs)}${fuelRow("Contingency", fuel.contingencyLbs)}${fuelRow("Alternate", fuel.alternateLbs)}
    ${fuelRow("Final reserve", fuel.finalReserveLbs)}${fuelRow("Required", fuel.requiredLbs, true)}${fuelRow("On board", fuel.onboardLbs, true)}
    ${extra === null || extra === undefined ? "" : fuelRow(extra < 0 ? "Short by" : "Extra", Math.abs(extra), true)}
  </table>`;
}

/** Fuel from check_flight_compliance when given (with its verdict), else from generate_nav_log. */
export function fuelBlock(
  compliance: BriefingCompliance | undefined,
  navLog: BriefingNavLog | undefined,
): string {
  if (compliance)
    return `${complianceFuel(compliance)}<p class="muted">Source: check_flight_compliance.</p>`;
  if (navLog?.fuel)
    return `${navLogFuel(navLog.fuel)}<p class="muted">Source: generate_nav_log (no regulatory check).</p>`;
  return "";
}

export function crewNotesBlock(notes: string | undefined): string {
  return notes ? `<div class="crew-notes">${escapeHtml(notes)}</div>` : "";
}
