// generate_flight_briefing: gathers the airports' weather and NOTAMs (as given, else fetched) and
// decides which sections the document has. html.ts renders it.

import { icaoFlightPlanMessage } from "../shared/icao-message";
import { airportRoles, briefingAirport, type BriefingAirport } from "./airports";
import {
  BRIEFING_SECTIONS,
  type BriefingSection,
  type GenerateFlightBriefingInput,
} from "./schema";

type Input = GenerateFlightBriefingInput;

export interface BriefingResult {
  flight: {
    aircraftId: string;
    aircraftType: string;
    flightRules: Input["flight"]["flightRules"];
    departureIcao: string;
    destinationIcao: string;
    alternateIcaos: string[];
    flightDate: string | null;
    offBlockTime: string | null;
    routeString: string | null;
  };
  /** The ICAO FPL message; null with missingFields until every mandatory field is given. */
  icaoMessage: string | null;
  missingFields: string[];
  airports: BriefingAirport[];
  /** check_flight_compliance's verdict when it was passed. */
  compliance: { isCompliant: boolean; failedChecks: string[] } | null;
  /** Sections in the document, in order. */
  sections: BriefingSection[];
  notes: string[];
  generatedAtUtc: string;
}

/** Why a section is missing when its data was not passed. */
const NEEDS: Partial<Record<BriefingSection, string>> = {
  nav_log: "pass generate_nav_log output as navLog",
  fuel: "pass check_flight_compliance output as compliance, or generate_nav_log output with fuel as navLog",
  weight_balance: "pass calculate_weight_balance output as weightBalance",
  weather_charts: "pass generate_weather_charts output as weatherCharts",
};

function hasData(section: BriefingSection, input: Input): boolean {
  switch (section) {
    case "nav_log":
      return input.navLog !== undefined;
    case "fuel":
      return input.compliance !== undefined || Boolean(input.navLog?.fuel);
    case "weight_balance":
      return input.weightBalance !== undefined;
    case "weather_charts":
      return input.weatherCharts !== undefined;
    case "crew_notes":
      return input.crewNotes !== undefined;
    default:
      return true;
  }
}

/** Sections to render, with a note for each one left out for lack of data. */
function chooseSections(input: Input, notes: string[]): BriefingSection[] {
  return BRIEFING_SECTIONS.filter((section) => {
    if (input.excludeSections.includes(section)) return false;
    if (hasData(section, input)) return true;
    const need = NEEDS[section];
    if (need) notes.push(`No ${section} section: ${need}.`);
    return false;
  });
}

function complianceVerdict(input: Input): BriefingResult["compliance"] {
  if (!input.compliance) return null;
  const failedChecks = input.compliance.checks
    .filter((check) => check.status === "fail")
    .map(
      (check) =>
        `${check.regulation ?? "check"}: ${check.details ?? check.description ?? "not met"}`,
    );
  return { isCompliant: input.compliance.isCompliant, failedChecks };
}

function flightSummary(flight: Input["flight"]): BriefingResult["flight"] {
  return {
    aircraftId: flight.aircraftId,
    aircraftType: flight.aircraftType,
    flightRules: flight.flightRules,
    departureIcao: flight.departureIcao,
    destinationIcao: flight.destinationIcao,
    alternateIcaos: [flight.alternateIcao, flight.secondAlternateIcao].filter(
      (icao): icao is string => Boolean(icao),
    ),
    flightDate: flight.flightDate ?? null,
    offBlockTime: flight.offBlockTime ?? null,
    routeString: flight.routeString ?? null,
  };
}

export async function buildBriefing(input: Input, now = new Date()): Promise<BriefingResult> {
  const notes: string[] = [];
  const sections = chooseSections(input, notes);
  const { flight } = input;
  const roles = airportRoles(flight);
  if (
    [
      flight.departureIcao,
      flight.destinationIcao,
      flight.alternateIcao,
      flight.secondAlternateIcao,
    ].includes("ZZZZ")
  )
    notes.push("Aerodromes given as ZZZZ have no weather or NOTAMs in the briefing.");
  const options = {
    metarTaf: input.metarTaf,
    notams: input.notams,
    isWeatherWanted: sections.includes("weather"),
    isNotamsWanted: sections.includes("notams"),
  };
  const airports = await Promise.all(roles.map((role) => briefingAirport(role, options)));
  const { message, missingFields } = icaoFlightPlanMessage(flight);
  return {
    flight: flightSummary(flight),
    icaoMessage: message,
    missingFields,
    airports,
    compliance: complianceVerdict(input),
    sections,
    notes,
    generatedAtUtc: now.toISOString(),
  };
}
