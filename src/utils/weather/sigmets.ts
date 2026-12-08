// Current SIGMETs from aviationweather.gov: international SIGMETs (/isigmet) and US domestic SIGMETs
// (/airsigmet), normalised to one shape and filtered by distance to the caller's points.
// API reference: https://aviationweather.gov/data/api/

import { z } from "zod";

import { distanceNm, intermediatePoint, type GeoPoint } from "../geodesy";
import { USER_AGENT } from "../user-agent";

const BASE_URL = "https://aviationweather.gov/api/data";
const TIMEOUT_MS = 15_000;
const NM_PER_DEGREE_LATITUDE = 60;

export interface Sigmet {
  /** "international" (ICAO format) or "us" (US domestic format). */
  format: "international" | "us";
  fir: string | null;
  /** TS, TURB, ICE, MTW, VA, TC, CONVECTIVE... as issued. */
  hazard: string;
  /** e.g. SEV, EMBD, OBSC; the volcano or cyclone name for VA / TC. */
  qualifier: string | null;
  baseFt: number | null;
  topFt: number | null;
  validFromUtc: string;
  validToUtc: string;
  raw: string;
  /** Polygon vertices, decimal degrees. */
  area: GeoPoint[];
}

export interface NearbySigmet extends Sigmet {
  /** Distance from the nearest given point to the SIGMET area; 0 when the point is inside it. */
  distanceNm: number;
}

const coordinate = z.object({ lat: z.number(), lon: z.number() });
const optionalNumber = z.number().nullish();
const optionalText = z.string().nullish();

const internationalRecord = z.object({
  firId: optionalText,
  hazard: optionalText,
  qualifier: optionalText,
  base: optionalNumber,
  top: optionalNumber,
  validTimeFrom: z.number(),
  validTimeTo: z.number(),
  rawSigmet: optionalText,
  coords: z.array(coordinate).nullish(),
});

const usRecord = z.object({
  airSigmetType: optionalText,
  icaoId: optionalText,
  hazard: optionalText,
  severity: optionalNumber,
  altitudeLow1: optionalNumber,
  altitudeHi1: optionalNumber,
  validTimeFrom: z.number(),
  validTimeTo: z.number(),
  rawAirSigmet: optionalText,
  coords: z.array(coordinate).nullish(),
});

const isoFromUnix = (seconds: number) => new Date(seconds * 1000).toISOString();
const toArea = (coords: z.infer<typeof coordinate>[] | null | undefined): GeoPoint[] =>
  (coords ?? []).map((point) => ({ latitude: point.lat, longitude: point.lon }));

function fromInternational(record: z.infer<typeof internationalRecord>): Sigmet {
  return {
    format: "international",
    fir: record.firId ?? null,
    hazard: record.hazard ?? "UNKNOWN",
    qualifier: record.qualifier ?? null,
    baseFt: record.base ?? null,
    topFt: record.top ?? null,
    validFromUtc: isoFromUnix(record.validTimeFrom),
    validToUtc: isoFromUnix(record.validTimeTo),
    raw: record.rawSigmet ?? "",
    area: toArea(record.coords),
  };
}

function fromUs(record: z.infer<typeof usRecord>): Sigmet {
  return {
    format: "us",
    fir: record.icaoId ?? null,
    hazard: record.hazard ?? "UNKNOWN",
    qualifier: null,
    baseFt: record.altitudeLow1 ?? null,
    topFt: record.altitudeHi1 ?? null,
    validFromUtc: isoFromUnix(record.validTimeFrom),
    validToUtc: isoFromUnix(record.validTimeTo),
    raw: record.rawAirSigmet ?? "",
    area: toArea(record.coords),
  };
}

async function getList(path: string): Promise<unknown[]> {
  const response = await fetch(`${BASE_URL}/${path}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 204) return [];
  if (!response.ok) throw new Error(`aviationweather.gov answered HTTP ${String(response.status)}`);
  const body: unknown = await response.json();
  return Array.isArray(body) ? (body as unknown[]) : [];
}

/** Records that fail validation are skipped, so one malformed SIGMET does not hide the others. */
function parseEach<T>(records: unknown[], schema: z.ZodType<T>): T[] {
  return records.flatMap((record) => {
    const parsed = schema.safeParse(record);
    return parsed.success ? [parsed.data] : [];
  });
}

/** All SIGMETs in force at `now`. Throws only when both lists fail to load. */
export async function fetchCurrentSigmets(now: Date = new Date()): Promise<Sigmet[]> {
  const [international, us] = await Promise.allSettled([
    getList("isigmet?format=json"),
    getList("airsigmet?format=json"),
  ]);
  if (international.status === "rejected" && us.status === "rejected") {
    throw new Error(`SIGMETs unavailable: ${String(international.reason)}; ${String(us.reason)}`);
  }
  const sigmets = [
    ...(international.status === "fulfilled"
      ? parseEach(international.value, internationalRecord).map(fromInternational)
      : []),
    ...(us.status === "fulfilled"
      ? parseEach(us.value, usRecord)
          .filter((record) => record.airSigmetType === "SIGMET")
          .map(fromUs)
      : []),
  ];
  const nowMs = now.getTime();
  return sigmets.filter(
    (sigmet) => Date.parse(sigmet.validFromUtc) <= nowMs && nowMs <= Date.parse(sigmet.validToUtc),
  );
}

/**
 * Distance from a point to a polygon, nautical miles; 0 inside. Ray casting and point-to-segment
 * distance in a local equirectangular projection centred on the point, accurate to a few percent
 * within a few hundred nautical miles.
 */
export function distanceToAreaNm(point: GeoPoint, area: readonly GeoPoint[]): number {
  const longitudeScale = Math.cos((point.latitude * Math.PI) / 180) * NM_PER_DEGREE_LATITUDE;
  // Longitude difference wrapped to -180..180, so areas across the antimeridian measure correctly.
  const deltaLongitude = (longitude: number) =>
    ((((longitude - point.longitude) % 360) + 540) % 360) - 180;
  const xy = area.map((vertex) => ({
    x: deltaLongitude(vertex.longitude) * longitudeScale,
    y: (vertex.latitude - point.latitude) * NM_PER_DEGREE_LATITUDE,
  }));
  let isInside = false;
  let nearest = Infinity;
  for (const [index, current] of xy.entries()) {
    const previous = xy[(index + xy.length - 1) % xy.length] ?? current;
    if (current.y > 0 !== previous.y > 0) {
      const crossingX =
        current.x + ((previous.x - current.x) * -current.y) / (previous.y - current.y);
      if (crossingX > 0) isInside = !isInside;
    }
    nearest = Math.min(nearest, distanceToSegment(current, previous));
  }
  return isInside ? 0 : nearest;
}

function distanceToSegment(start: { x: number; y: number }, end: { x: number; y: number }): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const fraction =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, (-start.x * dx - start.y * dy) / lengthSquared));
  return Math.hypot(start.x + fraction * dx, start.y + fraction * dy);
}

/** SIGMETs whose area comes within `radiusNm` of any point, nearest first. */
export function sigmetsNear(
  sigmets: readonly Sigmet[],
  points: readonly GeoPoint[],
  radiusNm: number,
): NearbySigmet[] {
  return sigmets
    .filter((sigmet) => sigmet.area.length >= 3)
    .map((sigmet) => ({
      ...sigmet,
      distanceNm: Math.round(
        Math.min(...points.map((point) => distanceToAreaNm(point, sigmet.area))),
      ),
    }))
    .filter((sigmet) => sigmet.distanceNm <= radiusNm)
    .sort((first, second) => first.distanceNm - second.distanceNm);
}

const ROUTE_SAMPLE_SPACING_NM = 10;

/**
 * The route's points plus points every 10 nm along each great-circle leg, so a SIGMET between two
 * waypoints is measured against the track, not only the waypoints.
 */
export function sampleRoute(points: readonly GeoPoint[]): GeoPoint[] {
  const samples: GeoPoint[] = points.slice(0, 1);
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    if (!from || !to) continue;
    const steps = Math.max(1, Math.ceil(distanceNm(from, to) / ROUTE_SAMPLE_SPACING_NM));
    for (let step = 1; step <= steps; step += 1)
      samples.push(intermediatePoint(from, to, step / steps));
  }
  return samples;
}
