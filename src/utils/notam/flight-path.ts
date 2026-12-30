// The flight as notam-relevance.ts compares NOTAMs with it: points along the route a few miles
// apart, each with the time it is passed and whether the aircraft may be at any level there. A
// direct line to each airport off the route (an alternate) is added, flown after the route.

import { distanceNm, intermediatePoint, type GeoPoint } from "../geodesy";

export interface FlightAirport extends GeoPoint {
  icao: string;
}

export interface NotamFlight {
  /** Departure, destination and alternates with a known position. */
  airports: readonly FlightAirport[];
  /** Departure to destination, in order. */
  routePoints: readonly GeoPoint[];
  departureMs: number;
  arrivalMs: number;
  cruiseAltitudeFt: number;
  corridorNm: number;
  verticalMarginFt: number;
  timeMarginMin: number;
  terminalRadiusNm: number;
}

export interface Period {
  fromMs: number;
  toMs: number;
}

/** A place on the way, and the period (margins included) in which the flight may be there. */
export interface PathSample extends GeoPoint, Period {
  /** Near an airport or on the way to an alternate: any level up to cruise. */
  isAnyLevel: boolean;
}

export interface FlightPath {
  samples: PathSample[];
  /** The whole flight and any diversion, margins included. */
  period: Period;
  /** Farthest an area may be from a sample and still count: the corridor plus half the spacing. */
  reachNm: number;
  corridorNm: number;
  /** Lowest and highest level en route, margins included. */
  enrouteFt: { lowest: number; highest: number };
}

const MINUTE_MS = 60_000;
const MIN_SPACING_NM = 5;
/** Keeps the comparison fast on a long route: samples are then farther apart. */
const MAX_ROUTE_SAMPLES = 2000;

interface Waypoint extends GeoPoint {
  alongNm: number;
}

function alongLine(points: readonly GeoPoint[], spacingNm: number): Waypoint[] {
  const waypoints: Waypoint[] = [];
  let alongNm = 0;
  let previous: GeoPoint | undefined;
  for (const point of points) {
    if (previous) {
      const legNm = distanceNm(previous, point);
      const steps = Math.ceil(legNm / spacingNm);
      for (let step = 1; step < steps; step += 1) {
        const position = intermediatePoint(previous, point, step / steps);
        waypoints.push({ ...position, alongNm: alongNm + (legNm * step) / steps });
      }
      alongNm += legNm;
    }
    waypoints.push({ latitude: point.latitude, longitude: point.longitude, alongNm });
    previous = point;
  }
  return waypoints;
}

const lengthNm = (points: readonly GeoPoint[]): number =>
  points.reduce(
    (sum, point, index) => sum + (index === 0 ? 0 : distanceNm(points[index - 1] ?? point, point)),
    0,
  );

function nearestTo(point: GeoPoint, waypoints: readonly Waypoint[]): Waypoint | undefined {
  let nearest: Waypoint | undefined;
  let nearestNm = Infinity;
  for (const waypoint of waypoints) {
    const distance = distanceNm(point, waypoint);
    if (distance < nearestNm) {
      nearest = waypoint;
      nearestNm = distance;
    }
  }
  return nearest;
}

/** Where the line to an alternate starts: the destination when it is close to it, else the nearest point of the route. */
function diversionStart(airport: FlightAirport, route: readonly Waypoint[], nearDestNm: number) {
  const destination = route[route.length - 1];
  const nearest = nearestTo(airport, route);
  if (!destination || !nearest) return undefined;
  return distanceNm(airport, destination) <= nearDestNm ? destination : nearest;
}

export function buildFlightPath(flight: NotamFlight): FlightPath {
  const { routePoints, departureMs, arrivalMs, corridorNm, terminalRadiusNm } = flight;
  const marginMs = flight.timeMarginMin * MINUTE_MS;
  const totalNm = lengthNm(routePoints);
  const spacingNm = Math.max(MIN_SPACING_NM, totalNm / MAX_ROUTE_SAMPLES);
  const route = alongLine(routePoints, spacingNm);
  const msPerNm = totalNm > 0 ? (arrivalMs - departureMs) / totalNm : 0;
  // The route's ends count as airports too, so a departure missing from the airport data is covered.
  const terminals = [...flight.airports, ...route.slice(0, 1), ...route.slice(-1)];
  const samples: PathSample[] = route.map(({ latitude, longitude, alongNm }) => {
    const passedMs = departureMs + alongNm * msPerNm;
    return {
      latitude,
      longitude,
      fromMs: passedMs - marginMs,
      toMs: passedMs + marginMs,
      isAnyLevel: terminals.some(
        (terminal) => distanceNm(terminal, { latitude, longitude }) <= terminalRadiusNm,
      ),
    };
  });
  for (const airport of flight.airports) {
    const start = diversionStart(airport, route, 2 * terminalRadiusNm);
    if (!start || distanceNm(start, airport) <= corridorNm) continue;
    const lineNm = distanceNm(start, airport);
    const toMs = arrivalMs + lineNm * msPerNm + marginMs;
    const line = alongLine([start, airport], spacingNm);
    samples.push(
      ...line.map(({ latitude, longitude }) => ({
        latitude,
        longitude,
        fromMs: departureMs - marginMs,
        toMs,
        isAnyLevel: true,
      })),
    );
  }
  return {
    samples,
    period: {
      fromMs: departureMs - marginMs,
      toMs: samples.reduce((latest, { toMs }) => Math.max(latest, toMs), arrivalMs + marginMs),
    },
    reachNm: corridorNm + spacingNm / 2,
    corridorNm,
    enrouteFt: {
      lowest: flight.cruiseAltitudeFt - flight.verticalMarginFt,
      highest: flight.cruiseAltitudeFt + flight.verticalMarginFt,
    },
  };
}
