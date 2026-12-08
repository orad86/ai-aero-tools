// aviationweather.gov airport records (GET /api/data/airport?ids=...&format=json), validated with zod.
// Units, checked against known airports: elev is metres (KDEN 1656), runway dimension is
// "length x width" in feet (LLBG 08/26 13327x148). The schema does not document the surface codes,
// so they are passed through as given.

import { z } from "zod";

import { getAviationWeatherJson } from "../../../utils/weather/aviation-weather";

const FT_PER_M = 3.28084;

/** The API's schema says string for lat/lon/elev; the JSON has numbers. Accept both. */
const numeric = z.union([z.number(), z.string()]).nullish();

const awcRunway = z.object({
  id: z.string(),
  dimension: z.string().nullish(),
  surface: z.string().nullish(),
});

const awcAirport = z.object({
  icaoId: z.string(),
  iataId: z.string().nullish(),
  name: z.string().nullish(),
  country: z.string().nullish(),
  lat: numeric,
  lon: numeric,
  elev: numeric,
  freqs: z.string().nullish(),
  runways: z.array(awcRunway).nullish(),
});

export interface Runway {
  /** As published, e.g. "08/26" or "09L/27R". */
  id: string;
  /** The runway ends' designators, e.g. ["08", "26"]. */
  designators: string[];
  lengthFt: number | null;
  widthFt: number | null;
  /** Surface code as aviationweather.gov gives it (its schema does not document the codes). */
  surface: string | null;
}

export interface Frequency {
  /** Service as published, e.g. ATIS, TWR, D-ATIS, LCL/P. */
  service: string;
  mhz: number;
}

export interface AwcAirport {
  icao: string;
  iata: string | null;
  name: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  elevationFt: number | null;
  runways: Runway[];
  frequencies: Frequency[];
}

const toNumber = (value: number | string | null | undefined): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const text = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" || trimmed === "-" ? null : trimmed;
};

function runwayOf(runway: z.infer<typeof awcRunway>): Runway {
  const [length, width] = (runway.dimension ?? "").split("x").map((part) => toNumber(part.trim()));
  return {
    id: runway.id,
    designators: runway.id
      .split("/")
      .map((end) => end.trim().toUpperCase())
      .filter((end) => /^\d{1,2}[LCR]?$/.test(end)),
    lengthFt: length ?? null,
    widthFt: width ?? null,
    surface: text(runway.surface),
  };
}

/** "ATIS,132.5;TWR,121.5" → [{ service: "ATIS", mhz: 132.5 }, { service: "TWR", mhz: 121.5 }]. */
export function parseFrequencies(freqs: string | null | undefined): Frequency[] {
  return (freqs ?? "").split(";").flatMap((entry) => {
    const [service, value] = entry.split(",").map((part) => part.trim());
    const mhz = toNumber(value);
    return service && mhz !== null ? [{ service, mhz }] : [];
  });
}

function airportOf(record: z.infer<typeof awcAirport>): AwcAirport | null {
  const latitude = toNumber(record.lat);
  const longitude = toNumber(record.lon);
  if (latitude === null || longitude === null) return null;
  const elevationM = toNumber(record.elev);
  return {
    icao: record.icaoId.toUpperCase(),
    iata: text(record.iataId),
    name: text(record.name),
    country: text(record.country),
    latitude,
    longitude,
    elevationFt: elevationM === null ? null : Math.round(elevationM * FT_PER_M),
    runways: (record.runways ?? []).map(runwayOf),
    frequencies: parseFrequencies(record.freqs),
  };
}

/** The airport's aviationweather.gov record, or null when the API has none for this code (HTTP 204, another code, no position). */
export async function fetchAwcAirport(icao: string): Promise<AwcAirport | null> {
  const records = z
    .array(awcAirport)
    .parse(await getAviationWeatherJson(`airport?ids=${encodeURIComponent(icao)}&format=json`));
  const record = records.find((item) => item.icaoId.toUpperCase() === icao);
  return record ? airportOf(record) : null;
}
