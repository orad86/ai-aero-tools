// Current SIGMETs from aviationweather.gov: international SIGMETs (/isigmet) and US domestic SIGMETs
// (/airsigmet), normalised to one shape and filtered by distance to the caller's points.
// API reference: https://aviationweather.gov/data/api/

import { z } from "zod";

import { distanceNm, intermediatePoint, normalizeLongitude, type GeoPoint } from "../geodesy";
import { dateParameter, getAviationWeatherJson } from "./aviation-weather";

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
  altitudeHi2: optionalNumber,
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

/** The higher of the two tops; a SIGMET "BLW 050" fills only the second. */
function usTopFt({ altitudeHi1, altitudeHi2 }: z.infer<typeof usRecord>): number | null {
  if (altitudeHi1 == null || altitudeHi2 == null) return altitudeHi1 ?? altitudeHi2 ?? null;
  return Math.max(altitudeHi1, altitudeHi2);
}

function fromUs(record: z.infer<typeof usRecord>): Sigmet {
  return {
    format: "us",
    fir: record.icaoId ?? null,
    hazard: record.hazard ?? "UNKNOWN",
    qualifier: null,
    baseFt: record.altitudeLow1 ?? null,
    topFt: usTopFt(record),
    validFromUtc: isoFromUnix(record.validTimeFrom),
    validToUtc: isoFromUnix(record.validTimeTo),
    raw: record.rawAirSigmet ?? "",
    area: toArea(record.coords),
  };
}

/** Records that fail validation are skipped, so one malformed SIGMET does not hide the others. */
function parseEach<T>(records: unknown[], schema: z.ZodType<T>): T[] {
  return records.flatMap((record) => {
    const parsed = schema.safeParse(record);
    return parsed.success ? [parsed.data] : [];
  });
}

export interface SigmetLists {
  sigmets: Sigmet[];
  /** Lists that failed to load, with the reason: their SIGMETs are missing from `sigmets`. */
  failures: { format: Sigmet["format"]; reason: string }[];
}

const failuresOf = (format: Sigmet["format"], result: PromiseSettledResult<unknown>) =>
  result.status === "rejected"
    ? [
        {
          format,
          reason: String(result.reason instanceof Error ? result.reason.message : result.reason),
        },
      ]
    : [];

/** Every SIGMET the source lists now or at the past time `at`, those not yet in force too. Never throws. */
export async function fetchIssuedSigmetLists(at?: Date): Promise<SigmetLists> {
  const [international, us] = await Promise.allSettled([
    getAviationWeatherJson(`isigmet?format=json${dateParameter(at)}`),
    getAviationWeatherJson(`airsigmet?format=json${dateParameter(at)}`),
  ]);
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
  return {
    sigmets,
    failures: [...failuresOf("international", international), ...failuresOf("us", us)],
  };
}

/** The SIGMETs in force now, or at the past time `at` (the source keeps 30 days). Never throws. */
export async function fetchSigmetLists(at?: Date): Promise<SigmetLists> {
  const { sigmets, failures } = await fetchIssuedSigmetLists(at);
  const atMs = (at ?? new Date()).getTime();
  return {
    sigmets: sigmets.filter(
      (sigmet) => Date.parse(sigmet.validFromUtc) <= atMs && atMs <= Date.parse(sigmet.validToUtc),
    ),
    failures,
  };
}

/** All SIGMETs in force now. Throws only when both lists fail to load. */
export async function fetchCurrentSigmets(): Promise<Sigmet[]> {
  const { sigmets, failures } = await fetchSigmetLists();
  if (failures.length === 2) {
    throw new Error(`SIGMETs unavailable: ${failures.map(({ reason }) => reason).join("; ")}`);
  }
  return sigmets;
}

/**
 * Distance from a point to a polygon, nautical miles; 0 inside. Ray casting and point-to-segment
 * distance in a local equirectangular projection centred on the point, accurate to a few percent
 * within a few hundred nautical miles.
 */
export function distanceToAreaNm(point: GeoPoint, area: readonly GeoPoint[]): number {
  const longitudeScale = Math.cos((point.latitude * Math.PI) / 180) * NM_PER_DEGREE_LATITUDE;
  // The outline is followed corner to corner, each step the short way round, so an area across the
  // antimeridian stays in one piece, and so does one on the far side of the world from the point.
  let from = point.longitude;
  let east = 0;
  const xy = area.map(({ latitude, longitude }) => {
    east += normalizeLongitude(longitude - from);
    from = longitude;
    return { x: east * longitudeScale, y: (latitude - point.latitude) * NM_PER_DEGREE_LATITUDE };
  });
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
