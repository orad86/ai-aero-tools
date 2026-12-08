// generate_general_declaration: the content of an ICAO Annex 9 General Declaration, from the flight
// and the crew, passenger, cargo and health declarations the caller gives.

import type { GenerateGeneralDeclarationInput } from "./schema";

type Input = GenerateGeneralDeclarationInput;

export interface GeneralDeclarationResult {
  direction: Input["direction"];
  flightNumber: string;
  flightDate: string;
  aircraft: { registration: string; type: string };
  route: {
    departureIcao: string;
    destinationIcao: string;
    placesInRoute: string[];
    /** Estimated off-block time, ISO 8601 UTC; null without flight.offBlockTime. */
    offBlockTimeUtc: string | null;
    arrivalTimeUtc: string | null;
    isArrivalTimeEstimated: boolean;
  };
  operator: Input["operator"];
  crew: Input["crew"];
  crewCount: number;
  passengers: Input["passengers"];
  passengerManifest: NonNullable<Input["passengerManifest"]>;
  cargo: Input["cargo"];
  health: Input["health"];
  authorizedAgentName: string | null;
  remarks: string | null;
  notes: string[];
}

const MINUTE_MS = 60_000;

/** flightDate + HHMM as ISO 8601 UTC. */
function offBlockUtc(flightDate: string, offBlockTime: string | undefined): string | null {
  if (!offBlockTime) return null;
  return `${flightDate}T${offBlockTime.slice(0, 2)}:${offBlockTime.slice(2)}:00Z`;
}

function arrival(input: Input, offBlock: string | null, notes: string[]) {
  if (input.arrivalTimeUtc) {
    const given = new Date(input.arrivalTimeUtc).toISOString();
    if (offBlock !== null && Date.parse(given) <= Date.parse(offBlock))
      notes.push("arrivalTimeUtc is not after the off-block time: check the date and time.");
    return { arrivalTimeUtc: given, isEstimated: false };
  }
  const eetMin = input.flight.totalEetMin;
  if (offBlock === null || eetMin === undefined) {
    notes.push(
      "No arrival time: give arrivalTimeUtc, or flight.offBlockTime and flight.totalEetMin.",
    );
    return { arrivalTimeUtc: null, isEstimated: false };
  }
  notes.push(
    "Arrival time estimated as off-block time + total EET (taxi time not included). Check it before signing.",
  );
  return {
    arrivalTimeUtc: new Date(Date.parse(offBlock) + eetMin * MINUTE_MS).toISOString(),
    isEstimated: true,
  };
}

/** The flight's pilot-in-command, when named, should be a crew member. */
function pilotCheck(input: Input): string | null {
  const named = input.flight.supplementary?.pilotInCommand;
  const surname = named?.trim().split(/\s+/).pop()?.toLowerCase();
  if (!surname || input.crew.some((member) => member.surname.toLowerCase() === surname))
    return null;
  return `flight.supplementary.pilotInCommand ("${named ?? ""}") matches no crew surname.`;
}

function crossChecks(input: Input, notes: string[]): void {
  const { flight } = input;
  if (!flight.registration)
    notes.push(
      `Registration taken from aircraftId (${flight.aircraftId}); set flight.registration if they differ.`,
    );
  const pilot = pilotCheck(input);
  if (pilot) notes.push(pilot);
  const isPassengerFlight = flight.flightType === "S" || flight.flightType === "N";
  if (input.passengers.totalOnBoard === 0 && isPassengerFlight)
    notes.push(
      "No passengers on a scheduled or non-scheduled flight: check that it is a cargo or positioning flight.",
    );
}

export function buildGeneralDeclaration(input: Input): GeneralDeclarationResult {
  const { flight } = input;
  const notes: string[] = [];
  const flightDate = input.flightDate ?? flight.flightDate ?? "";
  const offBlock = offBlockUtc(flightDate, flight.offBlockTime);
  const { arrivalTimeUtc, isEstimated } = arrival(input, offBlock, notes);
  crossChecks(input, notes);
  return {
    direction: input.direction,
    flightNumber: input.flightNumber ?? flight.aircraftId,
    flightDate,
    aircraft: { registration: flight.registration ?? flight.aircraftId, type: flight.aircraftType },
    route: {
      departureIcao: flight.departureIcao,
      destinationIcao: flight.destinationIcao,
      placesInRoute: input.placesInRoute ?? [],
      offBlockTimeUtc: offBlock,
      arrivalTimeUtc,
      isArrivalTimeEstimated: isEstimated,
    },
    operator: input.operator,
    crew: input.crew,
    crewCount: input.crew.length,
    passengers: input.passengers,
    passengerManifest: input.passengerManifest ?? [],
    cargo: input.cargo,
    health: input.health,
    authorizedAgentName: input.authorizedAgentName ?? null,
    remarks: input.remarks ?? null,
    notes,
  };
}
