import {
  fetchMetars,
  fetchTaf,
  type DecodedMetar,
  type DecodedTaf,
  type StationInfo,
} from "../../../utils/weather/aviation-weather";
import {
  fetchCurrentSigmets,
  sigmetsNear,
  type NearbySigmet,
} from "../../../utils/weather/sigmets";
import { loadAirports } from "../../../data/loaders";
import type { GeoPoint } from "../../../utils/geodesy";
import { fetchPireps, pirepHazards } from "./pireps";
import { metarHazards, tafHazards, worseThanForecast } from "./report-hazards";
import type { DetectWeatherHazardsInput } from "./schema";
import { hazard, type HazardSource, type WeatherHazard } from "./types";

export const HAZARD_SOURCES =
  "METAR, TAF, SIGMETs and pilot reports from NOAA's Aviation Weather Center (aviationweather.gov)";

export interface WeatherHazardsResult {
  icao: string;
  station: StationInfo | null;
  metar: string | null;
  taf: string | null;
  hazards: WeatherHazard[];
  countsBySource: Record<HazardSource, number>;
  pirepsConsidered: number;
  summary: string;
  /** Sources that failed to load; their hazards are missing from the list. */
  unavailable: string[];
  source: string;
}

function sigmetHazard(sigmet: NearbySigmet): WeatherHazard {
  const where =
    sigmet.distanceNm === 0 ? "over the airport" : `${String(sigmet.distanceNm)} nm away`;
  const kind = [sigmet.qualifier, sigmet.hazard].filter(Boolean).join(" ");
  return hazard({
    type: "sigmet",
    source: "sigmet",
    intensity: sigmet.qualifier,
    description: `SIGMET ${kind}${sigmet.fir ? ` (${sigmet.fir})` : ""}, ${where}`,
    timeUtc: sigmet.validFromUtc,
    validToUtc: sigmet.validToUtc,
    distanceNm: sigmet.distanceNm,
    baseFt: sigmet.baseFt,
    topFt: sigmet.topFt,
    raw: sigmet.raw,
  });
}

async function airportPosition(
  icao: string,
  station: StationInfo | null,
): Promise<GeoPoint | null> {
  if (station?.latitude != null && station.longitude != null)
    return { latitude: station.latitude, longitude: station.longitude };
  const airport = (await loadAirports()).find((candidate) => candidate.icao === icao);
  return airport ? { latitude: airport.lat, longitude: airport.lon } : null;
}

function summarize(icao: string, hazards: WeatherHazard[]): string {
  if (hazards.length === 0)
    return `No hazards found for ${icao} in the METAR, TAF, nearby SIGMETs or pilot reports.`;
  const types = [...new Set(hazards.map((item) => item.type))].join(", ");
  return `${String(hazards.length)} hazard report(s) for ${icao}: ${types}.`;
}

const settled = <T>(result: PromiseSettledResult<T>, fallback: T) =>
  result.status === "fulfilled" ? result.value : fallback;

function reportHazards(
  metar: DecodedMetar | undefined,
  taf: DecodedTaf | null,
  now: Date,
): WeatherHazard[] {
  const found = [...(metar ? metarHazards(metar) : []), ...(taf ? tafHazards(taf, now) : [])];
  const deviation = metar && taf ? worseThanForecast(metar, taf) : null;
  return deviation ? [...found, deviation] : found;
}

function countBySource(hazards: WeatherHazard[]): Record<HazardSource, number> {
  const count = (source: HazardSource) => hazards.filter((item) => item.source === source).length;
  return {
    metar: count("metar"),
    taf: count("taf"),
    sigmet: count("sigmet"),
    pirep: count("pirep"),
  };
}

/** Names of the sources that failed to load. */
function unavailableSources(results: {
  metarResult: PromiseSettledResult<unknown>;
  tafResult: PromiseSettledResult<unknown>;
  sigmetResult: PromiseSettledResult<unknown>;
  pirepResult: PromiseSettledResult<unknown>;
  hasPosition: boolean;
}): string[] {
  const failed = (result: PromiseSettledResult<unknown>) => result.status === "rejected";
  return [
    ...(failed(results.metarResult) ? ["METAR"] : []),
    ...(failed(results.tafResult) ? ["TAF"] : []),
    ...(failed(results.sigmetResult) || !results.hasPosition ? ["SIGMETs"] : []),
    ...(failed(results.pirepResult) ? ["pilot reports"] : []),
  ];
}

/** Hazards at and around an airport from its METAR and TAF, nearby SIGMETs and pilot reports. */
export async function detectWeatherHazards(
  input: DetectWeatherHazardsInput,
): Promise<WeatherHazardsResult> {
  const { icao, radiusNm, pirepHistoryHr } = input;
  const [metarResult, tafResult, sigmetResult, pirepResult] = await Promise.allSettled([
    fetchMetars(icao),
    fetchTaf(icao),
    fetchCurrentSigmets(),
    fetchPireps({ icao, radiusNm, hours: pirepHistoryHr }),
  ]);
  const reports = settled(metarResult, { station: null, metars: [] });
  const metar = reports.metars[0];
  const taf = settled(tafResult, null);
  if (!metar && !taf && metarResult.status === "rejected" && tafResult.status === "rejected") {
    throw new Error(
      `Could not load the METAR or TAF for ${icao} from aviationweather.gov; try again shortly.`,
    );
  }
  const position = await airportPosition(icao, reports.station);
  const sigmets = position ? sigmetsNear(settled(sigmetResult, []), [position], radiusNm) : [];
  const pireps = settled(pirepResult, []);
  const hazards = [
    ...reportHazards(metar, taf, new Date()),
    ...sigmets.map(sigmetHazard),
    ...pirepHazards(pireps, position),
  ];
  const unavailable = unavailableSources({
    metarResult,
    tafResult,
    sigmetResult,
    pirepResult,
    hasPosition: position !== null,
  });
  return {
    icao,
    station: reports.station,
    metar: metar?.raw ?? null,
    taf: taf?.raw ?? null,
    hazards,
    countsBySource: countBySource(hazards),
    pirepsConsidered: pireps.length,
    summary: summarize(icao, hazards),
    unavailable,
    source: HAZARD_SOURCES,
  };
}
