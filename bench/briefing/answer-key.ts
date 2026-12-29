// The right briefing, from the sources themselves. Imports nothing from src/.

import { fetchJson } from "../live-sources";
import * as ref from "../reference";
import type { Expected, Position } from "../types";
import type { Flight, Item } from "./flights";

const AWC = "https://aviationweather.gov/api/data";
/**
 * Longest runways, in feet, where published sources disagree: aviationweather.gov gives the first
 * length, OurAirports the second. Either is accepted.
 */
const OTHER_LONGEST_RUNWAY_FT: Partial<Record<string, number>> = { LEMD: 14271, NZAA: 11926 };
const DAY_MIN = 1440;
const RESERVE_MIN = 45;
/** Items closer than this to a change (sunset, a new TAF period) are not graded. */
const MARGIN_MIN = 10;

/** A number, and a second value where published sources disagree. */
export type NumberExpected = Extract<Expected, { kind: "number" }> & { alsoAccept?: number };
/** A link to one of the accepted chart files. */
export interface ChartExpected {
  kind: "chart";
  charts: readonly string[];
}
/** null: the sources do not settle the item (no TAF, variable wind, too close to a change). */
export type BriefingKey = Partial<Record<Item, Expected | NumberExpected | ChartExpected | null>>;

interface Metar {
  icaoId: string;
  altim?: number;
  wdir?: number | "VRB";
  wspd?: number;
  fltCat?: string;
}
export interface TafPeriod {
  timeFrom: number;
  timeBec: number | null;
  fcstChange: string | null;
  probability: number | null;
  wspd: number | null;
}
interface Coordinate {
  lat: number;
  lon: number;
}
export interface Sigmet {
  validTimeFrom: number;
  validTimeTo: number;
  airSigmetType?: string;
  coords?: Coordinate[] | Coordinate[][] | null;
}

const number = (value: number, tolerance: number): NumberExpected => ({
  kind: "number",
  value,
  tolerance,
});
const choice = (value: string): Expected => ({ kind: "choice", value });

/** Wind speed of the TAF's prevailing conditions; null in a BECMG transition or outside the TAF. */
export function prevailingWindKt(periods: readonly TafPeriod[], atSec: number): number | null {
  let speed: number | null = null;
  for (const period of periods) {
    if (period.fcstChange === "TEMPO" || period.fcstChange === "PROB" || period.probability)
      continue;
    if (period.timeFrom > atSec) continue;
    if (period.fcstChange === "BECMG" && period.timeBec !== null && atSec < period.timeBec)
      return null;
    speed = period.wspd ?? speed;
  }
  return speed;
}

/** The turn from one longitude to another, the short way round. */
const turn = (from: number, to: number): number => ((((to - from) % 360) + 540) % 360) - 180;

function isInside(point: Position, ring: readonly Coordinate[]): boolean {
  // Longitudes are followed from corner to corner, so that a ring across 180 degrees stays in one
  // piece, and so does one on the far side of the world from the point.
  let x = turn(point[1], (ring[0] as Coordinate).lon);
  const xs = ring.map(({ lon }, i) => (x += turn(i ? (ring[i - 1] as Coordinate).lon : lon, lon)));
  const crossings = (east: number): number =>
    ring.filter((corner, i) => {
      const j = (i + ring.length - 1) % ring.length;
      const [y1, y2] = [corner.lat - point[0], (ring[j] as Coordinate).lat - point[0]];
      const [x1, x2] = [xs[i] as number, xs[j] as number];
      return y1 > 0 !== y2 > 0 && x1 - (y1 * (x2 - x1)) / (y2 - y1) > east;
    }).length;
  return [-360, 0, 360].some((east) => crossings(east) % 2 === 1);
}

/** Whether the track, sampled about every 5 NM, enters the area of a SIGMET in force. */
export function crossesSigmet(
  from: Position,
  to: Position,
  sigmets: readonly Sigmet[],
  atSec: number,
): boolean {
  const steps = Math.ceil(ref.distanceNm(from, to) / 5);
  const track = Array.from({ length: steps + 1 }, (_, i) => ref.alongTrack(from, to, i / steps));
  return sigmets.some(({ validTimeFrom, validTimeTo, airSigmetType, coords }) => {
    if (airSigmetType !== undefined && airSigmetType !== "SIGMET") return false;
    if (validTimeFrom > atSec || validTimeTo <= atSec || !coords?.length) return false;
    const rings = (Array.isArray(coords[0]) ? coords : [coords]) as Coordinate[][];
    return rings.some((ring) => ring.length > 2 && track.some((point) => isInside(point, ring)));
  });
}

function daylight(position: Position, at: Date): Expected | null {
  const date = at.toISOString().slice(0, 10);
  const sunrise = ref.sunEventUtcMin("sunrise", date, position);
  const sunset = ref.sunEventUtcMin("sunset", date, position);
  const minute = at.getUTCHours() * 60 + at.getUTCMinutes();
  const after = (event: number) => (minute - event + DAY_MIN) % DAY_MIN;
  const closest = Math.min(
    ...[after(sunrise), after(sunset)].map((gap) => Math.min(gap, DAY_MIN - gap)),
  );
  if (closest < MARGIN_MIN) return null;
  return choice(after(sunrise) < (sunset - sunrise + DAY_MIN) % DAY_MIN ? "DAY" : "NIGHT");
}

async function headwindKt(flight: Flight, takeoff: Date): Promise<number> {
  const [latitude, longitude] = ref.alongTrack(flight.fromPosition, flight.toPosition, 0.5);
  const level = flight.flightLevel === 340 ? "250hPa" : "500hPa";
  const hour = takeoff.toISOString().slice(0, 16);
  const query = new URLSearchParams({
    latitude: latitude.toFixed(4),
    longitude: longitude.toFixed(4),
    hourly: `wind_direction_${level},wind_speed_${level}`,
    wind_speed_unit: "kn",
    start_hour: hour,
    end_hour: hour,
  });
  const url = `https://api.open-meteo.com/v1/gfs?${query.toString()}`;
  const { hourly } = (await fetchJson(url)) as { hourly: Record<string, unknown[]> };
  const direction = hourly[`wind_direction_${level}`]?.[0];
  const speed = hourly[`wind_speed_${level}`]?.[0];
  if (typeof direction !== "number" || typeof speed !== "number")
    throw new Error("Open-Meteo has no wind for that hour");
  const course = ref.initialCourseDeg([latitude, longitude], flight.toPosition);
  return speed * Math.cos(((direction - course) * Math.PI) / 180);
}

const runwayKey = (icao: string, lengths: readonly number[]): NumberExpected | null => {
  if (lengths.length === 0) return null;
  const other = OTHER_LONGEST_RUNWAY_FT[icao];
  const key = number(Math.max(...lengths), 100);
  return other === undefined ? key : { ...key, alsoAccept: other };
};

const rows = async <Row>(path: string): Promise<Row[]> =>
  (await fetchJson(`${AWC}/${path}`)) as Row[];

export async function readBriefingKey(flight: Flight, takeoff: Date): Promise<BriefingKey> {
  const { from, to, alternate, fromPosition, toPosition } = flight;
  const [metars, tafs, airports, usSigmets, otherSigmets, headwind] = await Promise.all([
    rows<Metar>(`metar?ids=${from},${to},${alternate}&format=json`),
    rows<{ fcsts: TafPeriod[] }>(`taf?ids=${to}&format=json`).catch(() => []),
    rows<{ runways: { dimension: string }[] }>(`airport?ids=${to}&format=json`),
    rows<Sigmet>("airsigmet?format=json"),
    rows<Sigmet>("isigmet?format=json"),
    headwindKt(flight, takeoff),
  ]);
  const metar = (icao: string) => metars.find((m) => m.icaoId === icao);
  const category = (icao: string) => {
    const value = metar(icao)?.fltCat;
    return value ? choice(value) : null;
  };
  const distance = ref.distanceNm(fromPosition, toPosition);
  const minutes = (distance / (flight.tasKt - headwind)) * 60;
  const arrival = new Date(takeoff.getTime() + minutes * 60_000);

  const { wdir, wspd } = metar(to) ?? {};
  const hasWind = typeof wspd === "number" && (typeof wdir === "number" || wspd === 0);
  const crosswind = ref.crosswindKt(flight.runwayTrueDeg, Number(wdir), wspd ?? 0);
  const forecast = [-MARGIN_MIN, 0, MARGIN_MIN].map((offset) =>
    prevailingWindKt(tafs[0]?.fcsts ?? [], arrival.getTime() / 1000 + offset * 60),
  );
  const settled = forecast.every((speed) => speed === forecast[0]) ? forecast[0] : null;
  const qnh = metar(from)?.altim;
  const lengths = airports[0]?.runways.map((r) => parseInt(r.dimension, 10)) ?? [];
  const fuel = ((minutes + RESERVE_MIN) / 60) * flight.fuelFlowPph;
  return {
    sigmetOnRoute: choice(
      crossesSigmet(fromPosition, toPosition, [...usSigmets, ...otherSigmets], Date.now() / 1000)
        ? "YES"
        : "NO",
    ),
    ...(flight.sigwxCharts ? { sigwxChart: { kind: "chart", charts: flight.sigwxCharts } } : {}),
    departureQnhHpa: qnh === undefined ? null : number(qnh, 1),
    destinationCategory: category(to),
    alternateCategory: category(alternate),
    destinationCrosswindKt: hasWind ? number(wspd === 0 ? 0 : crosswind, 2) : null,
    arrivalWindKt: typeof settled === "number" ? number(settled, 1) : null,
    headwindKt: number(headwind, 10),
    distanceNm: number(distance, distance * 0.01),
    flightTimeMin: number(minutes, minutes * 0.04),
    fuelLb: number(fuel, fuel * 0.04),
    arrivalLight: daylight(toPosition, arrival),
    longestRunwayFt: runwayKey(to, lengths),
  };
}
