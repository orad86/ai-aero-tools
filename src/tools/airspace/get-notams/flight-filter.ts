// get_notams' flight filter: every NOTAM ends up once, in `kept` with its relevance or in `dropped`
// with the reason. The comparison itself is src/utils/notam/notam-relevance.ts.

import {
  buildFlightPath,
  type FlightAirport,
  type FlightPath,
} from "../../../utils/notam/flight-path";
import {
  assessNotam,
  NOTAM_RELEVANCES,
  type NotamRelevance,
} from "../../../utils/notam/notam-relevance";
import { findBundledAirport } from "../shared/airport-lookup";
import type { NotamFlightInput } from "./schema";
import type { CategorizedNotam } from "./shape";

export interface DroppedNotam {
  id: string;
  location: string | null;
  category: CategorizedNotam["category"];
  reason: string;
}

export type RelevanceCounts = Record<NotamRelevance, number>;

export interface FlightContext {
  path: FlightPath;
  /** Airports whose own NOTAMs are filtered on time only. */
  airportIcaos: ReadonlySet<string>;
  /** The margins used, and what was assumed. */
  notes: string[];
}

export interface FilteredNotams {
  kept: CategorizedNotam[];
  dropped: DroppedNotam[];
  countsByRelevance: RelevanceCounts;
  notes: string[];
}

const marginsNote = (flight: NotamFlightInput): string =>
  `Margins used (this tool's own, not a published rule; change them in flight): ${String(flight.corridorNm)} NM either side of the route, ${String(flight.verticalMarginFt)} ft above and below cruise, ${String(flight.timeMarginMin)} min before and after each passing time (at a constant ground speed), and every level up to cruise within ${String(flight.terminalRadiusNm)} NM of the airports and on a direct line to each alternate.`;

export const coverageNote = (icao: string): string =>
  `This covers only what the source returned for ${icao}, not the whole route: call again for each other airport and each FIR the flight crosses.`;

/** Resolves the flight's airports; those of `icaos` that are airports count as such too. */
export async function flightContext(
  icaos: readonly string[],
  flight: NotamFlightInput,
): Promise<FlightContext> {
  const listed = new Set(flight.airportIcaos);
  const airports: FlightAirport[] = [];
  const unknown: string[] = [];
  for (const code of new Set([...listed, ...icaos])) {
    const airport = await findBundledAirport(code);
    if (airport) airports.push(airport);
    else if (listed.has(code)) unknown.push(code);
  }
  const added = airports.map((airport) => airport.icao).filter((code) => !listed.has(code));
  const path = buildFlightPath({
    ...flight,
    airports,
    departureMs: Date.parse(flight.departureTimeUtc),
    arrivalMs: Date.parse(flight.arrivalTimeUtc),
  });
  return {
    path,
    airportIcaos: new Set([...listed, ...airports.map((airport) => airport.icao)]),
    notes: [
      marginsNote(flight),
      ...(added.length > 0
        ? [
            `${added.join(", ")} ${added.length === 1 ? "is treated as one" : "are treated as some"} of the flight's airports.`,
          ]
        : []),
      ...(unknown.length > 0
        ? [
            `No position for ${unknown.join(", ")} in the bundled airport data: their own NOTAMs are kept, but the airspace around them is checked only where the route passes or ends.`,
          ]
        : []),
    ],
  };
}

const orderOf = (notam: CategorizedNotam): number =>
  notam.relevance ? NOTAM_RELEVANCES.indexOf(notam.relevance) : NOTAM_RELEVANCES.length;

export const byRelevance = (a: CategorizedNotam, b: CategorizedNotam): number =>
  orderOf(a) - orderOf(b);

function summaryNote(counts: RelevanceCounts, droppedCount: number): string {
  const keptCount = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const doubtful = counts.not_ruled_out;
  const doubt =
    doubtful > 0
      ? ` ${String(doubtful)} could not be ruled out (not_ruled_out): read them before relying on the list.`
      : "";
  return `Filtered for the flight: ${String(keptCount)} of ${String(keptCount + droppedCount)} NOTAMs kept, ${String(droppedCount)} listed in dropped with the reason.${doubt}`;
}

export function filterByFlight(notams: CategorizedNotam[], flight: FlightContext): FilteredNotams {
  const kept: CategorizedNotam[] = [];
  const dropped: DroppedNotam[] = [];
  const countsByRelevance: RelevanceCounts = {
    airport_outage: 0,
    affects_route: 0,
    not_ruled_out: 0,
    other: 0,
  };
  for (const notam of notams) {
    const assessment = assessNotam(notam, flight.path, flight.airportIcaos);
    const { reason } = assessment;
    if (assessment.isDropped) {
      const { id, location, category } = notam;
      dropped.push({ id, location, category, reason });
    } else {
      kept.push({ ...notam, relevance: assessment.relevance, reason });
      countsByRelevance[assessment.relevance] += 1;
    }
  }
  return {
    kept,
    dropped,
    countsByRelevance,
    notes: [summaryNote(countsByRelevance, dropped.length), ...flight.notes],
  };
}
