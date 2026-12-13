// generate_flight_briefing: every section unless excluded. Gathers the airports' weather and NOTAMs
// (as given, else fetched) and computes the nav log, fuel, W&B and charts the caller passed no output
// for. html.ts renders it.

import { icaoFlightPlanMessage } from "../shared/icao-message";
import { airportRoles, briefingAirport, type BriefingAirport } from "./airports";
import { computeSections, type BriefingNavLogSection, type ComputedSections } from "./compute";
import { hasOceanicInputs } from "./html-oceanic";
import type { MissingData } from "./missing";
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
  /** Sections in the document without data, with what each needs. */
  incompleteSections: { section: BriefingSection; needs: string }[];
  /** Data to ask the user for: isRequired when a section is incomplete without it, else a default stood in. */
  missingData: MissingData[];
  navLog: { totals: { distanceNm: number; eteMin: number } | null; source: string } | null;
  /** Fuel along the nav log (given or computed); null without a fuel flow. */
  fuel: BriefingNavLogSection["fuel"];
  weightBalance: {
    isWithinLimits: boolean | null;
    takeoffWeightLbs: number | null;
    source: string;
  } | null;
  notes: string[];
  generatedAtUtc: string;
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

function zzzzNote(flight: Input["flight"]): string[] {
  const icaos = [
    flight.departureIcao,
    flight.destinationIcao,
    flight.alternateIcao,
    flight.secondAlternateIcao,
  ];
  return icaos.includes("ZZZZ")
    ? ["Aerodromes given as ZZZZ have no weather or NOTAMs in the briefing."]
    : [];
}

function incomplete(sections: readonly BriefingSection[], computed: ComputedSections) {
  return sections.flatMap((section) => {
    const needs = computed.needs[section];
    return needs ? [{ section, needs }] : [];
  });
}

function flightPlanAsk(missingFields: readonly string[], sections: readonly BriefingSection[]) {
  if (missingFields.length === 0 || !sections.includes("flight_plan_form")) return [];
  const ask = `the flight plan fields still missing for the ICAO message: ${missingFields.join(", ")}`;
  return [{ section: "flight_plan_form" as const, ask, isRequired: false }];
}

export interface Briefing {
  result: BriefingResult;
  computed: ComputedSections;
}

export async function buildBriefing(input: Input, now = new Date()): Promise<Briefing> {
  const sections = BRIEFING_SECTIONS.filter(
    (section) =>
      !input.excludeSections.includes(section) &&
      (section !== "oceanic" || hasOceanicInputs(input)),
  );
  const { flight } = input;
  const options = {
    metarTaf: input.metarTaf,
    notams: input.notams,
    isWeatherWanted: sections.includes("weather"),
    isNotamsWanted: sections.includes("notams"),
  };
  const [airports, computed] = await Promise.all([
    Promise.all(airportRoles(flight).map((role) => briefingAirport(role, options))),
    computeSections(input, sections, now),
  ]);
  const { message, missingFields } = icaoFlightPlanMessage(flight);
  const incompleteSections = incomplete(sections, computed);
  const result: BriefingResult = {
    flight: flightSummary(flight),
    icaoMessage: message,
    missingFields,
    airports,
    compliance: complianceVerdict(input),
    sections,
    incompleteSections,
    missingData: [...computed.missing, ...flightPlanAsk(missingFields, sections)],
    navLog: computed.navLog && { totals: computed.navLog.totals, source: computed.navLog.source },
    fuel: computed.navLog?.fuel ?? null,
    weightBalance: computed.weightBalance && {
      isWithinLimits: computed.weightBalance.isWithinLimits,
      takeoffWeightLbs: computed.weightBalance.takeoffWeightLbs,
      source: computed.weightBalance.source,
    },
    notes: [
      ...zzzzNote(flight),
      ...incompleteSections.map(({ section, needs }) => `${section} not computed: needs ${needs}.`),
      ...computed.notes,
    ],
    generatedAtUtc: now.toISOString(),
  };
  return { result, computed };
}
