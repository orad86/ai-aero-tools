// Pilot reports near an airport from aviationweather.gov, keeping turbulence or icing of moderate or
// greater intensity (the AIRMET threshold; intensities per the FAA AIM, chapter 7). A report can
// carry two turbulence and two icing layers (tbInt1/2, icgInt1/2), each with its own base and top.

import { z } from "zod";

import { distanceNm, round, type GeoPoint } from "../../../utils/geodesy";
import { USER_AGENT } from "../../../utils/user-agent";
import { hazard, type WeatherHazard } from "./types";

const TIMEOUT_MS = 15_000;
/** MOD, MOD-SEV, MOD-EXTM, SEV, SEV-EXTM, EXTM, and HVY icing; not LGT-MOD (light to moderate). */
const SIGNIFICANT = /^(MOD|SEV|EXT|HVY)/;
/** Fields of each reported layer. */
const LAYER_FIELDS = [
  { kind: "turbulence", intensity: "tbInt1", base: "tbBas1", top: "tbTop1" },
  { kind: "turbulence", intensity: "tbInt2", base: "tbBas2", top: "tbTop2" },
  { kind: "icing", intensity: "icgInt1", base: "icgBas1", top: "icgTop1" },
  { kind: "icing", intensity: "icgInt2", base: "icgBas2", top: "icgTop2" },
] as const;

const optionalNumber = z.number().nullish();
/** Hundreds of feet; the OpenAPI schema types it as a string, the service sends a number. */
const hundredsOfFeet = z.union([z.number(), z.string()]).nullish();
const optionalText = z.string().nullish();

const pirepRecord = z.object({
  obsTime: z.number(),
  fltLvl: hundredsOfFeet,
  acType: optionalText,
  tbInt1: optionalText,
  tbBas1: optionalNumber,
  tbTop1: optionalNumber,
  tbInt2: optionalText,
  tbBas2: optionalNumber,
  tbTop2: optionalNumber,
  icgInt1: optionalText,
  icgBas1: optionalNumber,
  icgTop1: optionalNumber,
  icgInt2: optionalText,
  icgBas2: optionalNumber,
  icgTop2: optionalNumber,
  rawOb: optionalText,
  lat: optionalNumber,
  lon: optionalNumber,
});

export type PirepRecord = z.infer<typeof pirepRecord>;

interface ReportedLayer {
  kind: "turbulence" | "icing";
  intensity: string;
  baseFt: number | null;
  topFt: number | null;
}

const feet = (hundreds: number | string | null | undefined): number | null => {
  const value = typeof hundreds === "string" ? Number(hundreds) : hundreds;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value * 100 : null;
};

/** The significant turbulence and icing layers of a report. */
function significantLayers(record: PirepRecord): ReportedLayer[] {
  return LAYER_FIELDS.map((fields) => ({
    kind: fields.kind,
    intensity: record[fields.intensity] ?? "",
    baseFt: feet(record[fields.base]),
    topFt: feet(record[fields.top]),
  })).filter((layer) => SIGNIFICANT.test(layer.intensity));
}

function levelText(item: ReportedLayer, flightLevelFt: number | null): string {
  if (item.baseFt !== null && item.topFt !== null)
    return `${String(item.baseFt)}-${String(item.topFt)} ft`;
  if (flightLevelFt !== null) return `FL${String(flightLevelFt / 100).padStart(3, "0")}`;
  return "level not given";
}

function recordHazards(record: PirepRecord, airport: GeoPoint | null): WeatherHazard[] {
  const flightLevelFt = feet(record.fltLvl);
  const aircraft = record.acType ? ` (${record.acType})` : "";
  const position =
    record.lat != null && record.lon != null
      ? { latitude: record.lat, longitude: record.lon }
      : null;
  const distance = airport && position ? round(distanceNm(airport, position)) : null;
  return significantLayers(record).map((item) =>
    hazard({
      type: `pirep_${item.kind}`,
      source: "pirep",
      intensity: item.intensity,
      description: `Pilot report${aircraft}: ${item.intensity} ${item.kind} at ${levelText(item, flightLevelFt)}`,
      timeUtc: new Date(record.obsTime * 1000).toISOString(),
      distanceNm: distance,
      baseFt: item.baseFt ?? flightLevelFt,
      topFt: item.topFt ?? flightLevelFt,
      raw: record.rawOb ?? null,
    }),
  );
}

/** Pilot reports within `radiusNm` of the airport in the last `hours`. */
export async function fetchPireps(params: {
  icao: string;
  radiusNm: number;
  hours: number;
}): Promise<PirepRecord[]> {
  const query = `id=${encodeURIComponent(params.icao)}&distance=${String(Math.round(params.radiusNm))}&age=${String(params.hours)}&format=json`;
  const response = await fetch(`https://aviationweather.gov/api/data/pirep?${query}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 204) return [];
  if (!response.ok) throw new Error(`aviationweather.gov answered HTTP ${String(response.status)}`);
  const body: unknown = await response.json();
  return (Array.isArray(body) ? body : []).flatMap((record) => {
    const parsed = pirepRecord.safeParse(record);
    return parsed.success ? [parsed.data] : [];
  });
}

/** Hazards of moderate or greater turbulence or icing; `airport` (when known) gives their distance. */
export function pirepHazards(records: PirepRecord[], airport: GeoPoint | null): WeatherHazard[] {
  return records.flatMap((record) => recordHazards(record, airport));
}
