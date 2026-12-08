// The briefing's own navigation log, when the caller passed none, planned as the original
// ai-aero-tools did from the aircraft type, date/time and route: the route string expanded from the
// bundled data, GFS winds and temperatures along it (nav-winds.ts), the type's typical fuel flow and
// the original climb, descent and reserve defaults (nav-performance.ts), the alternate flown direct at
// fuelPlan.alternateCruiseLevel or, by default, about 100 ft per nm of its leg.

import { isaTemperatureC, speedOfSoundKt } from "../../../utils/atmosphere";
import { distanceNm } from "../../../utils/geodesy";
import { fetchAwcAirport } from "../../airspace/get-airport/awc-airport";
import { generateNavLog, type NavLogResult } from "../../navigation/generate-nav-log/logic";
import type { GenerateNavLogInput, WindLevel } from "../../navigation/generate-nav-log/schema";
import { expandRouteString, type RoutePoint } from "../../navigation/shared/route-string";
import { resolvePoint } from "../../navigation/shared/resolve-point";
import type { FlightInput } from "../shared/flight-schema";
import type { MissingData } from "./missing";
import { performanceFor, type Performance, type PlanOptions } from "./nav-performance";
import { toFlightLevel, windsOrNote } from "./nav-winds";

const FEET_PER_METRE = 3.28084;

export interface PlannedNavLog {
  result: NavLogResult;
  notes: string[];
  missing: MissingData[];
}

/** Cruise altitude, feet, from Item 15's level (F350, A045, S1130, M0840); null for VFR. */
export function cruiseAltitudeFt(level: string | undefined): number | null {
  const match = /^([FASM])(\d{3,4})$/.exec(level ?? "");
  if (!match) return null;
  const value = Number(match[2]);
  return match[1] === "F" || match[1] === "A"
    ? value * 100
    : Math.round(value * 10 * FEET_PER_METRE);
}

/** Departure time from the flight's date and off-block time, or undefined when either is missing. */
export function departureTimeUtc(flight: FlightInput): string | undefined {
  if (!flight.flightDate || !flight.offBlockTime) return undefined;
  const time = flight.offBlockTime;
  return `${flight.flightDate}T${time.slice(0, 2)}:${time.slice(2, 4)}:00Z`;
}

/** TAS: the flight's, or its Mach number at the forecast temperature (ISA when none). */
function cruiseTas(flight: FlightInput, altitudeFt: number, winds: readonly WindLevel[]): number {
  if (flight.cruiseTasKt !== undefined) return flight.cruiseTasKt;
  const temperatures = winds
    .filter((level) => level.altitudeFt === toFlightLevel(altitudeFt) * 100)
    .flatMap((level) => level.temperatureC ?? []);
  const oatC =
    temperatures.length > 0
      ? temperatures.reduce((sum, value) => sum + value, 0) / temperatures.length
      : isaTemperatureC(altitudeFt);
  return Math.round((flight.cruiseMach ?? 0) * speedOfSoundKt(oatC));
}

/** Why the flight cannot have a computed nav log (as data to ask for), or null when it can. */
export function navLogNeeds(flight: FlightInput, options: PlanOptions): string | null {
  if (flight.departureIcao === "ZZZZ" || flight.destinationIcao === "ZZZZ")
    return "the departure and destination ICAO codes";
  if (cruiseAltitudeFt(flight.cruiseLevel) === null)
    return "the cruising level or altitude (cruiseLevel, e.g. F350 or A045)";
  const hasSpeed =
    flight.cruiseTasKt !== undefined ||
    flight.cruiseMach !== undefined ||
    options.performance?.cruise?.tasKt !== undefined;
  if (!hasSpeed)
    return "the cruising true airspeed (cruiseTasKt, or performance.cruise.tasKt at a power setting) or Mach number (cruiseMach)";
  return null;
}

/** Airport elevation: the caller's, else aviationweather.gov's, else 0 ft (the original default), asked. */
async function elevationFt(
  icao: string,
  missing: MissingData[],
  given: number | undefined,
): Promise<number> {
  if (given !== undefined) return given;
  const airport = await fetchAwcAirport(icao).catch(() => null);
  if (airport?.elevationFt !== null && airport?.elevationFt !== undefined)
    return airport.elevationFt;
  missing.push({
    section: "nav_log",
    ask: `the elevation of ${icao} in feet (performance elevations)`,
    isRequired: false,
  });
  return 0;
}

/** Default alternate altitude: about 100 ft per nm of the leg, at least 3,000 ft, never above cruise. */
const ALTERNATE_FT_PER_NM = 100;
const MIN_ALTERNATE_FT = 3_000;

interface AlternateContext {
  flight: FlightInput;
  options: PlanOptions;
  cruiseFt: number;
  destination: RoutePoint | undefined;
}

/** The alternate's altitude: the fuel plan's level, else the default from the leg length (noted, asked). */
function alternateAltitudeFt(
  { flight, options, cruiseFt, destination }: AlternateContext,
  point: { latitude: number; longitude: number },
  report: { notes: string[]; missing: MissingData[] },
): number {
  const given = cruiseAltitudeFt(options.fuel?.alternateCruiseLevel);
  if (given !== null) return given;
  const legNm = destination ? distanceNm(destination, point) : 0;
  const byLength = Math.floor((legNm * ALTERNATE_FT_PER_NM) / 1000) * 1000;
  const altitudeFt = Math.min(cruiseFt, Math.max(MIN_ALTERNATE_FT, byLength));
  report.notes.push(
    `Alternate cruise altitude ${String(altitudeFt)} ft is a default (about 100 ft per nm of the ${String(Math.round(legNm))} nm leg, not above the cruise level).`,
  );
  report.missing.push({
    section: "fuel",
    ask: `the cruising level to the alternate ${flight.alternateIcao ?? ""} (fuelPlan.alternateCruiseLevel, e.g. F200); ${String(altitudeFt)} ft was assumed`,
    isRequired: false,
  });
  return altitudeFt;
}

async function alternateLeg(
  context: AlternateContext,
  report: { notes: string[]; missing: MissingData[] },
) {
  const { flight } = context;
  const icao = flight.alternateIcao;
  if (!icao || icao === "ZZZZ" || icao === flight.destinationIcao) return undefined;
  const point = await resolvePoint(icao);
  if (!point) return undefined;
  const { latitude, longitude } = point;
  const cruiseAltitudeFt = alternateAltitudeFt(context, point, report);
  return {
    leg: {
      routePoints: [{ identifier: icao, latitude, longitude, via: "DCT" }],
      cruiseAltitudeFt,
      elevationFt: await elevationFt(
        icao,
        report.missing,
        context.options.performance?.alternateElevationFt,
      ),
    },
    windPoint: { latitude, longitude, altitudeFt: cruiseAltitudeFt },
  };
}

/** Lower levels tried for an alternate too short for the cruise level, feet. */
const ALTERNATE_FALLBACK_FT = [15_000, 10_000, 5_000, 3_000];

/** Attempts in order: as given, the alternate at lower levels, no alternate, no climb and descent. */
function attemptsFor(input: GenerateNavLogInput): [GenerateNavLogInput, string | null][] {
  const { alternate } = input;
  const lower = alternate
    ? ALTERNATE_FALLBACK_FT.filter((ft) => ft < alternate.cruiseAltitudeFt).map(
        (ft): [GenerateNavLogInput, string] => [
          { ...input, alternate: { ...alternate, cruiseAltitudeFt: ft } },
          `Alternate planned at ${String(ft)} ft: the leg is too short to climb and descend at the level asked.`,
        ],
      )
    : [];
  return [
    [input, null],
    ...lower,
    [
      { ...input, alternate: undefined },
      "Planned without the alternate: it could not be planned at any level tried.",
    ],
    [
      { ...input, alternate: undefined, climb: undefined, descent: undefined },
      "Planned without climb and descent: the route is too short for them at these rates.",
    ],
  ];
}

/** The first attempt that plans (see attemptsFor), with its note. */
function planWithFallbacks(input: GenerateNavLogInput, notes: string[]): NavLogResult {
  let lastError: unknown = null;
  for (const [attempt, note] of attemptsFor(input)) {
    try {
      const result = generateNavLog(attempt);
      if (note) notes.push(note);
      return result;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

interface PlanParts {
  flight: FlightInput;
  route: { points: RoutePoint[] };
  altitudeFt: number;
  time: string | undefined;
  winds: WindLevel[];
  elevationsFt: [number, number];
  alternate: GenerateNavLogInput["alternate"];
  onboardLbs: number | undefined;
}

function navLogInput(parts: PlanParts, performance: Performance): GenerateNavLogInput {
  const { flight, route, altitudeFt, time, winds, elevationsFt, alternate, onboardLbs } = parts;
  const hasFuel = performance.cruise.fuelFlowPph !== undefined;
  return {
    routePoints: route.points,
    cruiseAltitudeFt: altitudeFt,
    cruise: performance.cruise,
    climb: performance.climb,
    descent: performance.descent,
    departureElevationFt: elevationsFt[0],
    destinationElevationFt: elevationsFt[1],
    winds: winds.length > 0 ? winds : undefined,
    departureTimeUtc: time,
    fuelOnboardLbs: hasFuel ? onboardLbs : undefined,
    reserves: performance.reserves,
    alternate,
    aircraftType: flight.aircraftType,
  };
}

/** Cruise TAS: the power setting's, else the flight's (or its Mach at the forecast temperature). */
function plannedTas(parts: PlanParts, options: PlanOptions, notes: string[]): number {
  const { flight, altitudeFt, winds } = parts;
  const given = options.performance?.cruise?.tasKt;
  if (given !== undefined) {
    if (flight.cruiseTasKt !== undefined && flight.cruiseTasKt !== given)
      notes.push(
        `Planned at ${String(given)} kt TAS (performance.cruise); the flight plan files ${String(flight.cruiseTasKt)} kt.`,
      );
    return given;
  }
  const tasKt = cruiseTas(flight, altitudeFt, winds);
  if (flight.cruiseMach !== undefined)
    notes.push(`TAS ${String(tasKt)} kt from M${String(flight.cruiseMach)}.`);
  return tasKt;
}

/** Nav log for the flight; throws with the reason when it cannot be planned. */
export async function planNavLog(
  flight: FlightInput,
  options: PlanOptions,
  onboardLbs: number | undefined,
): Promise<PlannedNavLog> {
  const altitudeFt = cruiseAltitudeFt(flight.cruiseLevel) ?? 0;
  const route = await expandRouteString(flight.routeString ?? "DCT", {
    departure: flight.departureIcao,
    destination: flight.destinationIcao,
  });
  const time = departureTimeUtc(flight);
  const notes = [...route.notes];
  const missing: MissingData[] = [];
  const given = options.performance;
  const [departureFt, destinationFt, alternate] = await Promise.all([
    elevationFt(flight.departureIcao, missing, given?.departureElevationFt),
    elevationFt(flight.destinationIcao, missing, given?.destinationElevationFt),
    alternateLeg(
      { flight, options, cruiseFt: altitudeFt, destination: route.points[route.points.length - 1] },
      { notes, missing },
    ),
  ]);
  const winds = await windsOrNote(
    { points: route.points, altitudeFt, time, alternate: alternate?.windPoint },
    notes,
  );
  const parts: PlanParts = {
    flight,
    route,
    altitudeFt,
    time,
    winds,
    elevationsFt: [departureFt, destinationFt],
    alternate: alternate?.leg,
    onboardLbs,
  };
  const performance = performanceFor(flight, options, plannedTas(parts, options, notes));
  notes.push(...performance.notes);
  const result = planWithFallbacks(navLogInput(parts, performance), notes);
  return { result, notes, missing: [...missing, ...performance.missing] };
}
