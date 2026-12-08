// The filed (FPL) message of ICAO Doc 4444 (PANS-ATM), Appendix 3: fields 3, 7, 8, 9, 10, 13, 15,
// 16 and 18. It is built only when every mandatory field is known; otherwise the missing ones are
// listed and the message is null, so nothing is ever filled in for the caller.

import { composeField18 } from "./field18";
import type { FlightInput } from "./flight-schema";

/** Minutes as HHMM, e.g. 95 → "0135". */
export function minutesToHhmm(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}${String(minutes % 60).padStart(2, "0")}`;
}

/** Field 15 cruising speed: N + 4 digits (knots) or M + 3 digits (Mach, hundredths); null when unknown. */
export function cruiseSpeedCode(
  flight: Pick<FlightInput, "cruiseTasKt" | "cruiseMach">,
): string | null {
  if (flight.cruiseTasKt !== undefined) return `N${String(flight.cruiseTasKt).padStart(4, "0")}`;
  if (flight.cruiseMach !== undefined)
    return `M${String(Math.round(flight.cruiseMach * 100)).padStart(3, "0")}`;
  return null;
}

/** Field 9: number (formations only), type and wake category, e.g. "C172/L". */
export function field9(flight: FlightInput): string {
  const count =
    flight.numberOfAircraft && flight.numberOfAircraft > 1 ? String(flight.numberOfAircraft) : "";
  return `${count}${flight.aircraftType}/${flight.wakeTurbulence}`;
}

/** The parts of the message that the flight may leave out, with what to set. */
function missingFields(flight: FlightInput): string[] {
  const missing: string[] = [];
  if (!flight.equipment) missing.push("equipment (Field 10a)");
  if (!flight.surveillance) missing.push("surveillance (Field 10b)");
  if (!flight.offBlockTime) missing.push("offBlockTime (Field 13)");
  if (cruiseSpeedCode(flight) === null) missing.push("cruiseTasKt or cruiseMach (Field 15)");
  if (!flight.cruiseLevel) missing.push("cruiseLevel (Field 15)");
  if (!flight.routeString) missing.push("routeString (Field 15)");
  if (flight.totalEetMin === undefined) missing.push("totalEetMin (Field 16)");
  return missing;
}

export interface IcaoMessage {
  /** The FPL message, one field per line; null when a mandatory field is missing. */
  message: string | null;
  missingFields: string[];
}

/** A value missingFields has already checked. */
function known<T>(value: T | null | undefined): T {
  if (value === undefined || value === null)
    throw new Error("A mandatory flight plan field is missing.");
  return value;
}

/** The ICAO FPL message for the flight, or the mandatory fields it still needs. */
export function icaoFlightPlanMessage(flight: FlightInput): IcaoMessage {
  const missing = missingFields(flight);
  if (missing.length > 0) return { message: null, missingFields: missing };
  const alternates = [flight.alternateIcao, flight.secondAlternateIcao].filter(Boolean).join(" ");
  const lines = [
    `(FPL-${flight.aircraftId}-${flight.flightRules}${flight.flightType}`,
    `-${field9(flight)}-${known(flight.equipment)}/${known(flight.surveillance)}`,
    `-${flight.departureIcao}${known(flight.offBlockTime)}`,
    `-${known(cruiseSpeedCode(flight))}${known(flight.cruiseLevel)} ${known(flight.routeString)}`,
    `-${flight.destinationIcao}${minutesToHhmm(known(flight.totalEetMin))}${alternates ? ` ${alternates}` : ""}`,
    `-${composeField18(flight)})`,
  ];
  return { message: lines.join("\n"), missingFields: [] };
}
