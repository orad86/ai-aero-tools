// The briefing's own sections: flight identification, route summary, weather, NOTAMs and crew notes,
// in the old briefing's layout (departure and destination side by side). Every value from the caller
// or an upstream source goes through escapeHtml.

import { escapeHtml } from "../../../utils/escape-xml";
import { generateAlert } from "../../../utils/html-templates";
import type { FlightInput } from "../shared/flight-schema";
import { cruiseSpeedCode, minutesToHhmm } from "../shared/icao-message";
import type { BriefingAirport, BriefingNotam } from "./airports";

/** Informational NOTAMs shown per airport; critical and operational ones are always shown in full. */
export const MAX_INFORMATIONAL_NOTAMS = 20;

const ROLE_LABELS: Record<BriefingAirport["role"], string> = {
  departure: "Departure",
  destination: "Destination",
  alternate: "Alternate",
  second_alternate: "Second alternate",
  enroute_alternate: "En-route alternate",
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

export function flightIdentification(flight: FlightInput): string {
  return `
  <div class="data-row">
    ${item("Callsign", flight.aircraftId)}${item("Aircraft type", flight.aircraftType)}${item("Registration", flight.registration)}
    ${item("Flight rules", RULES[flight.flightRules])}${item("Date (UTC)", flight.flightDate)}${item("Pilot-in-command", flight.supplementary?.pilotInCommand)}
  </div>`;
}

const nameOf = (airports: readonly BriefingAirport[], icao: string | undefined) =>
  airports.find((airport) => airport.icao === icao)?.name ?? null;

function endpoint(title: string, items: string): string {
  return `<div class="subsection"><div class="subsection-title">${escapeHtml(title)}</div><div class="data-row">${items}</div></div>`;
}

export interface RouteSummary {
  flight: FlightInput;
  airports: readonly BriefingAirport[];
  icaoMessage: string | null;
  missingFields: string[];
  totals: { distanceNm: number; eteMin: number } | null;
}

function alternates({ flight, airports }: RouteSummary): string {
  const list = [flight.alternateIcao, flight.secondAlternateIcao].filter((icao): icao is string =>
    Boolean(icao),
  );
  if (list.length === 0) return "";
  const items = list
    .map((icao, index) => {
      const name = nameOf(airports, icao);
      return item(
        index === 0 ? "1st alternate" : "2nd alternate",
        name ? `${icao} (${name})` : icao,
      );
    })
    .join("");
  return endpoint("Alternates", items);
}

export function routeSummary(summary: RouteSummary): string {
  const { flight, airports, totals } = summary;
  const eet = flight.totalEetMin === undefined ? null : minutesToHhmm(flight.totalEetMin);
  const message = summary.icaoMessage
    ? `<div class="mono-box">${escapeHtml(summary.icaoMessage)}</div>`
    : `<p class="muted">No ICAO message: missing ${escapeHtml(summary.missingFields.join(", "))}.</p>`;
  const planned = totals
    ? `${item("Distance", `${String(Math.round(totals.distanceNm))} nm`)}${item("Planned ETE", minutesToHhmm(Math.round(totals.eteMin)))}`
    : "";
  return `
  <div class="two-col">
    ${endpoint("Departure", `${item("Airport", flight.departureIcao)}${item("Name", nameOf(airports, flight.departureIcao))}${item("Off-block (UTC)", flight.offBlockTime)}`)}
    ${endpoint("Destination", `${item("Airport", flight.destinationIcao)}${item("Name", nameOf(airports, flight.destinationIcao))}${item("Total EET", eet)}`)}
  </div>
  ${alternates(summary)}
  <div class="subsection">
    <div class="subsection-title">Cruise and route</div>
    <div class="data-row">${item("Cruising speed", cruiseSpeedCode(flight))}${item("Cruising level", flight.cruiseLevel)}${planned}</div>
    <div class="mono-box">${escapeHtml(flight.routeString ?? "Route not given")}</div>
  </div>
  <div class="subsection"><div class="subsection-title">ICAO flight plan message</div>${message}</div>`;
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

/** Departure and destination side by side, then the alternates. */
const inColumns = (blocks: readonly string[]) => `<div class="two-col">${blocks.join("")}</div>`;

const pairs = (blocks: readonly string[]) =>
  Array.from({ length: Math.ceil(blocks.length / 2) }, (_, index) =>
    inColumns(blocks.slice(index * 2, index * 2 + 2)),
  ).join("");

export function weatherBlock(airports: readonly BriefingAirport[]): string {
  return pairs(
    airports.map((airport) => {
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
    }),
  );
}

/** "2027-01-15 16:00Z" from an ISO-8601 UTC time. */
const shortUtc = (iso: string) => `${new Date(iso).toISOString().slice(0, 16).replace("T", " ")}Z`;

function notamBox(notam: BriefingNotam): string {
  const upcoming = notam.upcomingFromUtc
    ? `<strong>UPCOMING, from ${escapeHtml(shortUtc(notam.upcomingFromUtc))}</strong>\n`
    : "";
  return `<div class="notam ${notam.category}">${upcoming}${escapeHtml(notam.text)}</div>`;
}

function emptyNotamList(notams: BriefingAirport["notams"]): string {
  const source = escapeHtml(notams?.source ?? "");
  if (notams?.isPossiblyIncomplete)
    return `<p class="muted">No NOTAMs found (${source}); the list may be incomplete.</p>`;
  return notams?.isNearTermOnly
    ? `<p class="muted">No NOTAMs for today and tomorrow (${source}).</p>`
    : `<p class="muted">No NOTAMs in force or upcoming (${source}).</p>`;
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
  return pairs(
    airports.map(
      (airport) => `
  <div class="subsection">
    <div class="subsection-title">${escapeHtml(airportTitle(airport))}</div>
    ${airportNotes(airport, /NOTAM/)}
    ${notamList(airport)}
  </div>`,
    ),
  );
}

/** The crew notes, or an empty box to write in. */
export function crewNotesBlock(notes: string | undefined): string {
  return notes
    ? `<div class="crew-notes">${escapeHtml(notes)}</div>`
    : `<div class="crew-notes empty">&nbsp;</div>`;
}

/** A section the briefing could not compute: what it needs. */
export function notComputed(needs: string): string {
  return `<div class="not-computed"><strong>Not computed:</strong> needs ${escapeHtml(needs)}.</div>`;
}
