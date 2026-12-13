// The briefing's oceanic and diversions section: the oceanic track, the equal-time points between
// en-route alternates and the countries overflown, each only when given. Values are escaped.

import { escapeHtml } from "../../../utils/escape-xml";
import { generateAlert } from "../../../utils/html-templates";
import { minutesToHhmm } from "../shared/icao-message";
import type { BriefingCountriesCrossed, BriefingOceanicTrack, BriefingPet } from "./schema-oceanic";

export interface OceanicInputs {
  pet?: BriefingPet;
  oceanicTrack?: BriefingOceanicTrack;
  countriesCrossed?: BriefingCountriesCrossed;
}

export const hasOceanicInputs = ({ pet, oceanicTrack, countriesCrossed }: OceanicInputs) =>
  pet !== undefined || oceanicTrack !== undefined || countriesCrossed !== undefined;

const subsection = (title: string, body: string) =>
  `<div class="subsection"><div class="subsection-title">${escapeHtml(title)}</div>${body}</div>`;

const row = (cells: readonly string[], isBold = false) =>
  `<tr${isBold ? ' class="bold"' : ""}>${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`;

const header = (cells: readonly string[]) =>
  `<tr>${cells.map((cell) => `<th>${escapeHtml(cell)}</th>`).join("")}</tr>`;

const levels = (values: readonly number[] | undefined) =>
  values && values.length > 0 ? values.map((level) => `FL${String(level)}`).join(" ") : "—";

const nm = (value: number | undefined) => (value === undefined ? "—" : String(Math.round(value)));

function trackBlock(track: BriefingOceanicTrack): string {
  const direction = track.direction ? ` (${track.direction}bound)` : "";
  const validity = `Valid ${track.validFromUtc ?? "?"} to ${track.validToUtc ?? "?"} UTC${track.issuedBy ? `, issued by ${track.issuedBy}` : ""}`;
  const reminders = generateAlert({
    title: "Reminders, not procedures",
    items: [
      "Compare the track's validity with your estimate for its first oceanic point.",
      "Read the track message remarks (PBCS tracks, oceanic clearance or RCL timing, data link).",
      ...(track.remarks ?? []),
    ],
    type: "info",
  });
  return subsection(
    `Oceanic track NAT ${track.id}${direction}`,
    `<div class="muted">${escapeHtml(validity)}</div>
     <div class="mono-box">${escapeHtml(track.waypoints.join(" "))}</div>
     <div class="muted">Eastbound levels: ${escapeHtml(levels(track.eastFlightLevels))}; westbound: ${escapeHtml(levels(track.westFlightLevels))}</div>
     ${reminders}`,
  );
}

function etpRows(etp: BriefingPet["etps"][number]): string[] {
  return etp.scenarios.map((scenario) =>
    row(
      [
        `${etp.from} / ${etp.to}`,
        scenario.name,
        scenario.nearestIdentifier ?? "—",
        nm(scenario.distanceFromDepartureNm),
        nm(scenario.distanceBackNm),
        nm(scenario.distanceOnwardNm),
        minutesToHhmm(Math.round(scenario.timeMin)),
        scenario.fuelLbs === null || scenario.fuelLbs === undefined
          ? "—"
          : `${String(Math.round(scenario.fuelLbs))} lbs`,
      ],
      scenario.name === etp.criticalScenario,
    ),
  );
}

function etpBlock(pet: BriefingPet): string {
  const table = `<table>${header(["Alternates", "Scenario", "Near", "From departure (NM)", "Back (NM)", "Onward (NM)", "Time (HHMM)", "Fuel"])}${pet.etps.flatMap(etpRows).join("")}</table>`;
  return subsection(
    "Equal-time points (calculate_pet)",
    `${table}<div class="muted">Bold: the critical scenario of each pair. Diverting direct; figures as calculate_pet gave them.</div>`,
  );
}

function countriesBlock(countries: BriefingCountriesCrossed): string {
  const rows = countries.map((country) =>
    row([country.code, country.name, nm(country.entryDistanceNm)]),
  );
  return subsection(
    "Countries overflown (find_enroute_route)",
    `<table>${header(["Code", "Country", "Entry (NM from departure)"])}${rows.join("")}</table>
     <div class="muted">Land boundaries, not FIRs: check overflight permits and conflict-zone notices (EASA CZIBs, FAA NOTAMs and SFARs).</div>`,
  );
}

/** The section's content: each part given, in flight order of interest. */
export function oceanicBlock({ pet, oceanicTrack, countriesCrossed }: OceanicInputs): string {
  return [
    oceanicTrack ? trackBlock(oceanicTrack) : "",
    pet ? etpBlock(pet) : "",
    countriesCrossed ? countriesBlock(countriesCrossed) : "",
  ].join("");
}
