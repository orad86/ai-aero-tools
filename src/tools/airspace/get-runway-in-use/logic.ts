// get_runway_in_use: which runway directions aircraft are landing on and taking off from right now
// (live ADS-B), and which direction the surface wind favours. The two are reported side by side;
// neither is substituted for the other.

import type { TrafficSource } from "../../../utils/adsb/area";
import { variationAt } from "../../navigation/shared/route-legs";
import { fetchAwcAirport, type AwcAirport } from "../get-airport/awc-airport";
import { MOVEMENT_NOTE, aircraftAround, movementOf, type TrafficAircraft } from "../shared/traffic";
import {
  ALIGNMENT_NOTE,
  OBSERVATION_RADIUS_NM,
  observedUse,
  runwayDirections,
  windComponents,
  type RunwayDirection,
  type RunwayUse,
  type WindComponents,
} from "./runways";
import type { GetRunwayInUseInput } from "./schema";
import { latestWind, windFromMetar, type SurfaceWind } from "./wind";

/** Below this the wind favours no runway, knots. */
const CALM_WIND_KT = 3;

export interface RunwayInUseResult {
  airport: { icao: string; name: string | null };
  observedAtUtc: string;
  /** The ADS-B source that answered; null when none did. */
  trafficSource: string | null;
  landing: RunwayUse[];
  takeoff: RunwayUse[];
  wind: SurfaceWind | null;
  windComponents: WindComponents[];
  /** Direction with the strongest headwind; null with no wind, calm or variable wind. */
  favoredByWind: string[] | null;
  /** What the answer rests on: observed traffic, the wind only, or nothing. */
  basis: "traffic" | "wind" | "none";
  notes: string[];
}

async function airportWithRunways(icao: string): Promise<AwcAirport> {
  let airport: AwcAirport | null;
  try {
    airport = await fetchAwcAirport(icao);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The runway list comes from aviationweather.gov, which did not answer (${reason}). Try again later.`,
    );
  }
  if (!airport || airport.runways.length === 0) {
    throw new Error(
      `aviationweather.gov lists no runways for ${icao}, so the runway in use cannot be worked out.`,
    );
  }
  return airport;
}

async function windOrNote(
  input: GetRunwayInUseInput,
  notes: string[],
): Promise<SurfaceWind | null> {
  if (input.metar) {
    const wind = windFromMetar(input.metar);
    if (!wind) notes.push("No wind group found in the METAR given.");
    return wind;
  }
  try {
    const wind = await latestWind(input.icao);
    if (!wind) notes.push("No METAR with a wind in the last 2 hours.");
    return wind;
  } catch (error) {
    notes.push(`METAR not available (${error instanceof Error ? error.message : String(error)}).`);
    return null;
  }
}

async function trafficOrNote(
  airport: AwcAirport,
  notes: string[],
  sources?: readonly TrafficSource[],
): Promise<{ source: string | null; aircraft: TrafficAircraft[] }> {
  try {
    const { source, aircraft } = await aircraftAround(
      { center: airport, radiusNm: OBSERVATION_RADIUS_NM },
      sources,
    );
    return {
      source,
      aircraft: aircraft.map((item) => ({
        ...item,
        movement: movementOf(item, airport.elevationFt ?? 0),
      })),
    };
  } catch (error) {
    notes.push(
      `Live traffic not available (${error instanceof Error ? error.message : String(error)}).`,
    );
    return { source: null, aircraft: [] };
  }
}

function windVerdict(
  directions: readonly RunwayDirection[],
  wind: SurfaceWind | null,
  notes: string[],
) {
  if (!wind) return { components: [], favored: null };
  if (wind.directionDeg === null || wind.isVariable) {
    notes.push("The wind is variable: it favours no runway.");
    return { components: [], favored: null };
  }
  const components = windComponents(directions, {
    directionDeg: wind.directionDeg,
    speedKt: wind.speedKt,
  });
  if (wind.speedKt < CALM_WIND_KT) {
    notes.push(
      `The wind is below ${String(CALM_WIND_KT)} kt: it favours no runway; noise-abatement or preferential runways usually decide.`,
    );
    return { components, favored: null };
  }
  if (wind.gustKt !== null)
    notes.push(
      `Components use the steady ${String(wind.speedKt)} kt; gusts reach ${String(wind.gustKt)} kt.`,
    );
  return { components, favored: components[0]?.designators ?? null };
}

/** Runway directions in use from live traffic, next to the wind-favoured direction. */
export async function getRunwayInUse(
  input: GetRunwayInUseInput,
  sources?: readonly TrafficSource[],
  now = new Date(),
): Promise<RunwayInUseResult> {
  const airport = await airportWithRunways(input.icao);
  const notes: string[] = [];
  const variation = variationAt(airport, now);
  if (variation === null)
    notes.push("WMM2025 does not cover today: runway headings are magnetic, not true.");
  const directions = runwayDirections(airport.runways, variation);
  const [wind, traffic] = await Promise.all([
    windOrNote(input, notes),
    trafficOrNote(airport, notes, sources),
  ]);
  const landing = observedUse(directions, traffic.aircraft, "arriving");
  const takeoff = observedUse(directions, traffic.aircraft, "departing");
  const { components, favored } = windVerdict(directions, wind, notes);
  const hasTraffic = landing.length > 0 || takeoff.length > 0;
  if (!hasTraffic && traffic.source) notes.push("No aircraft were seen landing or taking off.");
  return {
    airport: { icao: airport.icao, name: airport.name },
    observedAtUtc: now.toISOString(),
    trafficSource: traffic.source,
    landing,
    takeoff,
    wind,
    windComponents: components,
    favoredByWind: favored,
    basis: hasTraffic ? "traffic" : favored ? "wind" : "none",
    notes: [
      ...notes,
      ALIGNMENT_NOTE,
      MOVEMENT_NOTE,
      "Confirm the runway in use on the ATIS or with ATC.",
    ],
  };
}
