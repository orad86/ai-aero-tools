// aviationweather.gov Data API client: METAR and TAF, validated with zod and decoded into named,
// unit-suffixed fields. The API decodes the reports itself; this module only renames and types them.
// API reference: https://aviationweather.gov/data/api/

import { z } from "zod";

import { HttpStatusError, withRetry } from "../retry";
import { USER_AGENT } from "../user-agent";

export const AVIATION_WEATHER_HOST = "aviationweather.gov";
const BASE_URL = `https://${AVIATION_WEATHER_HOST}/api/data`;
const TIMEOUT_MS = 15_000;

const nullableNumber = z.number().nullish();
/** "VRB" for variable wind, a number of degrees otherwise. */
const windDirection = z.union([z.number(), z.string()]).nullish();
/** Statute miles: a number, "6+" for 6 or more, "" or null when not given. */
const visibility = z.union([z.number(), z.string()]).nullish();
const cloudLayer = z.object({
  cover: z.string(),
  base: nullableNumber,
  type: z.string().nullish(),
});

const metarRecord = z.object({
  icaoId: z.string(),
  name: z.string().nullish(),
  lat: nullableNumber,
  lon: nullableNumber,
  elev: nullableNumber,
  obsTime: z.number(),
  reportTime: z.string().nullish(),
  receiptTime: z.string().nullish(),
  rawOb: z.string(),
  temp: nullableNumber,
  dewp: nullableNumber,
  wdir: windDirection,
  wspd: nullableNumber,
  wgst: nullableNumber,
  visib: visibility,
  altim: nullableNumber,
  vertVis: nullableNumber,
  wxString: z.string().nullish(),
  clouds: z.array(cloudLayer).nullish(),
  fltCat: z.string().nullish(),
});

const tafPeriodRecord = z.object({
  timeFrom: z.number(),
  timeTo: z.number(),
  timeBec: nullableNumber,
  fcstChange: z.string().nullish(),
  probability: nullableNumber,
  wdir: windDirection,
  wspd: nullableNumber,
  wgst: nullableNumber,
  wshearHgt: nullableNumber,
  visib: visibility,
  vertVis: nullableNumber,
  wxString: z.string().nullish(),
  clouds: z.array(cloudLayer).nullish(),
});

const tafRecord = z.object({
  icaoId: z.string(),
  name: z.string().nullish(),
  issueTime: z.string(),
  validTimeFrom: z.number(),
  validTimeTo: z.number(),
  rawTAF: z.string(),
  fcsts: z.array(tafPeriodRecord).nullish(),
});

type RawCloudLayer = z.infer<typeof cloudLayer>;
type RawMetar = z.infer<typeof metarRecord>;
type RawTafPeriod = z.infer<typeof tafPeriodRecord>;

export interface CloudLayer {
  /** FEW, SCT, BKN, OVC, OVX, CLR, SKC, NSC, CAVOK... as reported. */
  cover: string;
  /** Base above ground level, feet. Null for clear-sky codes. */
  baseFt: number | null;
  /** CB or TCU when reported. */
  cloudType: string | null;
}

export interface Wind {
  /** Degrees true; null when the wind is variable (VRB) or not reported. */
  directionDeg: number | null;
  isVariable: boolean;
  speedKt: number | null;
  gustKt: number | null;
}

export interface Visibility {
  /** Statute miles as decoded by the source. */
  visibilitySm: number | null;
  /** True when the report says "or more" (6+ SM, e.g. 9999 or CAVOK). */
  isOrMore: boolean;
}

export interface DecodedMetar extends Wind, Visibility {
  raw: string;
  observedAtUtc: string;
  /** Nominal report time and the time the source received it, when given. */
  reportedAtUtc: string | null;
  receivedAtUtc: string | null;
  temperatureC: number | null;
  dewpointC: number | null;
  altimeterHpa: number | null;
  verticalVisibilityFt: number | null;
  /** Present-weather codes, e.g. "-RA BR". */
  weather: string | null;
  clouds: CloudLayer[];
  /** Lowest BKN, OVC or OVX layer, or vertical visibility (14 CFR 1.1 "ceiling"); null if none. */
  ceilingFt: number | null;
  /** VFR, MVFR, IFR or LIFR, as the source computes it. */
  flightCategory: string | null;
}

export interface TafPeriod extends Wind, Visibility {
  fromUtc: string;
  toUtc: string;
  /** null for the base forecast; FM, BECMG, TEMPO or PROB otherwise. */
  changeIndicator: string | null;
  /** BECMG only: when the change is complete; it happens at some time between fromUtc and this. */
  changeCompleteUtc: string | null;
  probabilityPct: number | null;
  windShearHeightFt: number | null;
  verticalVisibilityFt: number | null;
  weather: string | null;
  clouds: CloudLayer[];
  ceilingFt: number | null;
}

export interface DecodedTaf {
  raw: string;
  issuedAtUtc: string;
  validFromUtc: string;
  validToUtc: string;
  periods: TafPeriod[];
}

export interface StationInfo {
  icao: string;
  name: string | null;
  latitude: number | null;
  longitude: number | null;
  elevationFt: number | null;
}

const CEILING_COVERS = new Set(["BKN", "OVC", "OVX"]);
const FT_PER_M = 3.28084;

const isoFromUnix = (seconds: number) => new Date(seconds * 1000).toISOString();

function decodeClouds(layers: RawCloudLayer[] | null | undefined): CloudLayer[] {
  return (layers ?? []).map((layer) => ({
    cover: layer.cover,
    baseFt: layer.base ?? null,
    cloudType: layer.type ?? null,
  }));
}

/** 14 CFR 1.1: the lowest broken or overcast layer, or the vertical visibility into an obscuration. */
export function ceilingFt(
  clouds: CloudLayer[],
  verticalVisibilityFt: number | null,
): number | null {
  const bases = clouds
    .filter((layer) => CEILING_COVERS.has(layer.cover) && layer.baseFt !== null)
    .map((layer) => layer.baseFt ?? 0);
  if (verticalVisibilityFt !== null) bases.push(verticalVisibilityFt);
  return bases.length > 0 ? Math.min(...bases) : null;
}

function decodeWind(record: { wdir?: unknown; wspd?: number | null; wgst?: number | null }): Wind {
  const isVariable = record.wdir === "VRB";
  return {
    directionDeg: typeof record.wdir === "number" ? record.wdir : null,
    isVariable,
    speedKt: record.wspd ?? null,
    gustKt: record.wgst ?? null,
  };
}

function decodeVisibility(value: number | string | null | undefined): Visibility {
  if (typeof value === "number") return { visibilitySm: value, isOrMore: false };
  if (!value) return { visibilitySm: null, isOrMore: false };
  const isOrMore = value.endsWith("+");
  const number = Number.parseFloat(value);
  return { visibilitySm: Number.isFinite(number) ? number : null, isOrMore };
}

const isoOrNull = (value: string | null | undefined) =>
  value ? new Date(value).toISOString() : null;

function decodeMetar(record: RawMetar): DecodedMetar {
  const clouds = decodeClouds(record.clouds);
  const verticalVisibilityFt = record.vertVis ?? null;
  return {
    raw: record.rawOb,
    observedAtUtc: isoFromUnix(record.obsTime),
    reportedAtUtc: isoOrNull(record.reportTime),
    receivedAtUtc: isoOrNull(record.receiptTime),
    temperatureC: record.temp ?? null,
    dewpointC: record.dewp ?? null,
    ...decodeWind(record),
    ...decodeVisibility(record.visib),
    altimeterHpa: record.altim ?? null,
    verticalVisibilityFt,
    weather: record.wxString ?? null,
    clouds,
    ceilingFt: ceilingFt(clouds, verticalVisibilityFt),
    flightCategory: record.fltCat ?? null,
  };
}

function decodeTafPeriod(record: RawTafPeriod): TafPeriod {
  const clouds = decodeClouds(record.clouds);
  // The API gives vertical visibility and the wind-shear layer top in feet (OpenAPI schema).
  const verticalVisibilityFt = record.vertVis ?? null;
  return {
    fromUtc: isoFromUnix(record.timeFrom),
    toUtc: isoFromUnix(record.timeTo),
    changeIndicator: record.fcstChange ?? null,
    changeCompleteUtc: record.timeBec ? isoFromUnix(record.timeBec) : null,
    probabilityPct: record.probability ?? null,
    ...decodeWind(record),
    ...decodeVisibility(record.visib),
    windShearHeightFt: record.wshearHgt ?? null,
    verticalVisibilityFt,
    weather: record.wxString ?? null,
    clouds,
    ceilingFt: ceilingFt(clouds, verticalVisibilityFt),
  };
}

/** GET `${BASE_URL}/${path}`, tried twice; an empty list for 204 (unknown station or no report), throws on other errors. */
export function getAviationWeatherJson(path: string): Promise<unknown[]> {
  return withRetry(async () => {
    const response = await fetch(`${BASE_URL}/${path}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 204 No Content: the station is unknown or has no report in the window.
    if (response.status === 204) return [];
    if (!response.ok)
      throw new HttpStatusError(
        `aviationweather.gov answered HTTP ${String(response.status)}`,
        response,
      );
    const body: unknown = await response.json();
    return Array.isArray(body) ? (body as unknown[]) : [];
  });
}

export interface MetarReports {
  station: StationInfo | null;
  /** Newest first. */
  metars: DecodedMetar[];
}

/** The `date` parameter for the reports in force at a past time; empty for the current ones. */
export const dateParameter = (at: Date | undefined): string =>
  at ? `&date=${encodeURIComponent(`${at.toISOString().slice(0, 19)}Z`)}` : "";

const idList = (icaos: readonly string[]) => encodeURIComponent(icaos.join(","));

/** METAR records of the last `hours` hours, newest first. */
async function metarRecords(icaos: readonly string[], hours: number): Promise<RawMetar[]> {
  const path = `metar?ids=${idList(icaos)}&format=json&hours=${String(hours)}`;
  const records = z.array(metarRecord).parse(await getAviationWeatherJson(path));
  return [...records].sort((first, second) => second.obsTime - first.obsTime);
}

/** METARs of the last `hours` hours (1-24), newest first. Empty when the station has none. */
export async function fetchMetars(icao: string, hours = 1): Promise<MetarReports> {
  const records = await metarRecords([icao], hours);
  const newest = records[0];
  const station: StationInfo | null = newest
    ? {
        icao: newest.icaoId,
        name: newest.name ?? null,
        latitude: newest.lat ?? null,
        longitude: newest.lon ?? null,
        elevationFt:
          newest.elev === null || newest.elev === undefined
            ? null
            : Math.round(newest.elev * FT_PER_M),
      }
    : null;
  return { station, metars: records.map(decodeMetar) };
}

/** The newest METAR of each airport in the last `hours` hours, by ICAO code, in one request. */
export async function fetchLatestMetars(
  icaos: readonly string[],
  hours: number,
): Promise<Map<string, DecodedMetar>> {
  const oldestFirst = (await metarRecords(icaos, hours)).reverse();
  return new Map(oldestFirst.map((record) => [record.icaoId, decodeMetar(record)]));
}

/** TEMPO and PROB groups; the base forecast, FM and BECMG are the prevailing conditions. */
export const isTemporary = ({ changeIndicator }: TafPeriod): boolean =>
  changeIndicator === "TEMPO" || (changeIndicator ?? "").startsWith("PROB");

/**
 * Ends each prevailing forecast by the time the next one has replaced it. When a BECMG starts with
 * the TAF, the source gives the base forecast the end of the whole TAF.
 */
function endWhenReplaced(period: TafPeriod, index: number, periods: TafPeriod[]): TafPeriod {
  if (isTemporary(period)) return period;
  const next = periods.slice(index + 1).find((later) => !isTemporary(later));
  if (!next || period.toUtc <= next.fromUtc) return period;
  return { ...period, toUtc: next.changeCompleteUtc ?? next.fromUtc };
}

function decodeTaf(taf: z.infer<typeof tafRecord>): DecodedTaf {
  return {
    raw: taf.rawTAF,
    issuedAtUtc: new Date(taf.issueTime).toISOString(),
    validFromUtc: isoFromUnix(taf.validTimeFrom),
    validToUtc: isoFromUnix(taf.validTimeTo),
    periods: (taf.fcsts ?? []).map(decodeTafPeriod).map(endWhenReplaced),
  };
}

/**
 * The TAF of each airport by ICAO code, in one request: the current one, or the one in force at
 * `at` (the source keeps 30 days). Airports without a TAF are left out.
 */
export async function fetchTafs(
  icaos: readonly string[],
  at?: Date,
): Promise<Map<string, DecodedTaf>> {
  const path = `taf?ids=${idList(icaos)}&format=json${dateParameter(at)}`;
  const records = z.array(tafRecord).parse(await getAviationWeatherJson(path));
  // Reversed, so that an airport's first record wins if it has two.
  return new Map(records.reverse().map((record) => [record.icaoId, decodeTaf(record)]));
}

/** The current TAF, or null when the station has none. */
export async function fetchTaf(icao: string): Promise<DecodedTaf | null> {
  return [...(await fetchTafs([icao])).values()][0] ?? null;
}
