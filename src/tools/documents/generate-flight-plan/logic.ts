// generate_flight_plan: the ICAO FPL message and Field 18 for the flight, from what the caller gave.

import { composeField18 } from "../shared/field18";
import { icaoFlightPlanMessage } from "../shared/icao-message";
import type { GenerateFlightPlanInput } from "./schema";

export interface FlightPlanResult {
  aircraftId: string;
  departureIcao: string;
  destinationIcao: string;
  /** The FPL message (ICAO Doc 4444, Appendix 3); null until every mandatory field is given. */
  icaoMessage: string | null;
  /** Mandatory fields the message still needs; they print blank on the form. */
  missingFields: string[];
  /** Field 18 as filed, with DOF/ and REG/ added. */
  otherInformation: string;
  notes: string[];
}

export function buildFlightPlan({ flight }: GenerateFlightPlanInput): FlightPlanResult {
  const { message, missingFields } = icaoFlightPlanMessage(flight);
  const notes =
    missingFields.length > 0
      ? [
          `No ICAO message until these are given: ${missingFields.join(", ")}. They print blank on the form.`,
        ]
      : [];
  notes.push(
    "Field 19 (supplementary information) is on the form only; it is not part of the FPL message.",
  );
  return {
    aircraftId: flight.aircraftId,
    departureIcao: flight.departureIcao,
    destinationIcao: flight.destinationIcao,
    icaoMessage: message,
    missingFields,
    otherInformation: composeField18(flight),
    notes,
  };
}
