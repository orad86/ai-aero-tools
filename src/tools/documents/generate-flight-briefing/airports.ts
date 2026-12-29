// The briefing's airports: weather and NOTAMs as the caller passed them, else fetched (METAR/TAF from
// aviationweather.gov, NOTAMs from SkyLink or Notamify), and names from the bundled database.

import { findBundledAirport } from "../../airspace/shared/airport-lookup";
import { getNotams } from "../../airspace/get-notams/logic";
import { isLaterThanNow } from "../../airspace/get-notams/normalize";
import { getNotamsInput } from "../../airspace/get-notams/schema";
import { getMetarTaf } from "../../weather/get-metar-taf/logic";
import { getMetarTafInput } from "../../weather/get-metar-taf/schema";
import { parseField18 } from "../shared/field18";
import type { FlightInput } from "../shared/flight-schema";
import { notamCategory, type NotamCategory } from "../../../utils/notam/notam-category";
import type { MetarTafItem, NotamsItem } from "./schema";

export type AirportRole =
  "departure" | "destination" | "alternate" | "second_alternate" | "enroute_alternate";

/** En-route alternates briefed at most, from Field 18 RALT/. */
export const MAX_ENROUTE_ALTERNATES = 8;

export interface BriefingNotam {
  id: string | null;
  qcode: string | null;
  category: NotamCategory;
  /** B) start when it is later than now, ISO-8601 UTC; null once in force or not known. */
  upcomingFromUtc: string | null;
  text: string;
}

export interface BriefingWeather {
  metar: string | null;
  taf: string | null;
  /** given: from metarTaf; fetched: from aviationweather.gov; null: not available. */
  source: "given" | "fetched" | null;
}

export interface BriefingNotams {
  notams: BriefingNotam[];
  source: string;
  isPossiblyIncomplete: boolean;
  /** Notamify is asked for today and tomorrow only, so NOTAMs that start later are not listed. */
  isNearTermOnly: boolean;
}

export interface BriefingAirport {
  role: AirportRole;
  icao: string;
  name: string | null;
  /** null when the weather section is left out. */
  weather: BriefingWeather | null;
  /** null when the NOTAM section is left out or no source answered (see notes). */
  notams: BriefingNotams | null;
  notes: string[];
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The ICAO codes of Field 18 RALT/ (en-route alternates), in order; names without a code skipped. */
export function enRouteAlternates(otherInformation: string | undefined): string[] {
  return parseField18(otherInformation ?? "")
    .filter((item) => item.indicator === "RALT")
    .flatMap((item) => item.text.toUpperCase().split(/\s+/))
    .filter((token) => /^[A-Z]{4}$/.test(token))
    .slice(0, MAX_ENROUTE_ALTERNATES);
}

/** Departure, destination, alternates and RALT/ en-route alternates, each airport once (its first role), ZZZZ left out. */
export function airportRoles(flight: FlightInput): { role: AirportRole; icao: string }[] {
  const candidates: { role: AirportRole; icao: string | undefined }[] = [
    { role: "departure", icao: flight.departureIcao },
    { role: "destination", icao: flight.destinationIcao },
    { role: "alternate", icao: flight.alternateIcao },
    { role: "second_alternate", icao: flight.secondAlternateIcao },
    ...enRouteAlternates(flight.otherInformation).map((icao) => ({
      role: "enroute_alternate" as const,
      icao,
    })),
  ];
  const seen = new Set<string>();
  return candidates.flatMap(({ role, icao }) => {
    if (!icao || icao === "ZZZZ" || seen.has(icao)) return [];
    seen.add(icao);
    return [{ role, icao }];
  });
}

const rawOf = (item: { raw: string } | null | undefined) => item?.raw ?? null;

async function weatherFor(
  icao: string,
  given: MetarTafItem | undefined,
  notes: string[],
): Promise<BriefingWeather> {
  if (given) return { metar: rawOf(given.metar), taf: rawOf(given.taf), source: "given" };
  try {
    const result = await getMetarTaf(getMetarTafInput.parse({ icao }));
    return { metar: rawOf(result.metar), taf: rawOf(result.taf), source: "fetched" };
  } catch (error) {
    notes.push(`METAR/TAF not available: ${reasonOf(error)}`);
    return { metar: null, taf: null, source: null };
  }
}

const toBriefingNotam = (notam: {
  id?: string;
  qcode?: string | null;
  startUtc?: string | null;
  text: string;
}): BriefingNotam => ({
  id: notam.id ?? null,
  qcode: notam.qcode ?? null,
  category: notamCategory(notam),
  upcomingFromUtc: isLaterThanNow(notam.startUtc ?? null) ? (notam.startUtc ?? null) : null,
  text: notam.text,
});

async function notamsFor(
  icao: string,
  given: NotamsItem | undefined,
  notes: string[],
): Promise<BriefingNotams | null> {
  try {
    const list = given ?? (await getNotams(getNotamsInput.parse({ icao })));
    if (list.isPossiblyIncomplete)
      notes.push("The NOTAM list may be incomplete (see get_notams notes).");
    const isNearTermOnly = list.source === "Notamify";
    if (isNearTermOnly)
      notes.push("NOTAMs from Notamify cover today and tomorrow only; later ones are not listed.");
    return {
      isNearTermOnly,
      notams: list.notams.map(toBriefingNotam),
      source: given ? `given (${given.source ?? "get_notams"})` : String(list.source),
      isPossiblyIncomplete: list.isPossiblyIncomplete ?? false,
    };
  } catch (error) {
    notes.push(`NOTAMs not available: ${reasonOf(error)}`);
    return null;
  }
}

async function nameOf(icao: string): Promise<string | null> {
  try {
    return (await findBundledAirport(icao))?.name ?? null;
  } catch {
    return null;
  }
}

export interface AirportOptions {
  metarTaf?: MetarTafItem[];
  notams?: NotamsItem[];
  isWeatherWanted: boolean;
  isNotamsWanted: boolean;
}

/** One airport: its name, weather and NOTAMs (only for the sections wanted). */
export async function briefingAirport(
  airport: { role: AirportRole; icao: string },
  options: AirportOptions,
): Promise<BriefingAirport> {
  const notes: string[] = [];
  const givenWeather = options.metarTaf?.find((item) => item.icao === airport.icao);
  const givenNotams = options.notams?.find((item) => item.icao === airport.icao);
  const [name, weather, notams] = await Promise.all([
    nameOf(airport.icao),
    options.isWeatherWanted ? weatherFor(airport.icao, givenWeather, notes) : null,
    options.isNotamsWanted ? notamsFor(airport.icao, givenNotams, notes) : null,
  ]);
  return { ...airport, name, weather, notams, notes };
}
