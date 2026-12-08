import { distanceNm, initialBearingDeg, round, type GeoPoint } from "../../../utils/geodesy";
import {
  classifyPixel,
  echoIntensity,
  ECHO_INTENSITIES,
  isUncovered,
  type EchoIntensity,
} from "./classify";
import {
  fetchCoverageTile,
  fetchRadarTile,
  latestRadarFrame,
  RAINVIEWER_ATTRIBUTION,
} from "./rainviewer";
import type { CheckPrecipitationInput } from "./schema";
import {
  pixelCenter,
  TILE_SIZE_PX,
  tilesCoveringCircle,
  type TileAddress,
} from "../../../utils/web-mercator";

/** RainViewer's highest zoom since 2026: about 0.6 nm per pixel at the equator. */
const ZOOM = 7;

export interface EchoLocation {
  distanceNm: number;
  bearingDeg: number;
  intensity: EchoIntensity;
}

export interface PrecipitationResult {
  frameTimeUtc: string;
  latitude: number;
  longitude: number;
  radiusNm: number;
  /** Share of the circle that a radar covers. 0 means "no data", not "no precipitation". */
  radarCoveragePct: number;
  hasPrecipitation: boolean;
  /** Shares of the covered part of the circle. */
  precipitationPct: number;
  intensityPct: Record<EchoIntensity, number>;
  snowPct: number;
  /** Echo whose colour is not in RainViewer's table (type and intensity unknown). */
  unclassifiedPct: number;
  /** Strongest echo, dBZ (lower bound of its colour's range); null without precipitation. */
  maxReflectivityDbz: number | null;
  maxIntensity: EchoIntensity | null;
  nearestPrecipitation: EchoLocation | null;
  nearestHeavyPrecipitation: EchoLocation | null;
  notes: string[];
  attribution: string;
}

interface Tally {
  inside: number;
  covered: number;
  echo: number;
  snow: number;
  unclassified: number;
  intensity: Record<EchoIntensity, number>;
  maxDbz: number | null;
  nearest: { distance: number; point: GeoPoint; intensity: EchoIntensity } | null;
  nearestHeavy: { distance: number; point: GeoPoint; intensity: EchoIntensity } | null;
}

const emptyTally = (): Tally => ({
  inside: 0,
  covered: 0,
  echo: 0,
  snow: 0,
  unclassified: 0,
  intensity: { light: 0, moderate: 0, heavy: 0, extreme: 0 },
  maxDbz: null,
  nearest: null,
  nearestHeavy: null,
});

function recordEcho(
  tally: Tally,
  found: { point: GeoPoint; distance: number; echo: { type: string; minDbz: number } },
) {
  const { point, distance, echo } = found;
  const intensity = echoIntensity(echo.minDbz);
  tally.echo += 1;
  tally.intensity[intensity] += 1;
  if (echo.type === "snow") tally.snow += 1;
  tally.maxDbz = Math.max(tally.maxDbz ?? -Infinity, echo.minDbz);
  if (!tally.nearest || distance < tally.nearest.distance)
    tally.nearest = { distance, point, intensity };
  const isHeavy = intensity === "heavy" || intensity === "extreme";
  if (isHeavy && (!tally.nearestHeavy || distance < tally.nearestHeavy.distance))
    tally.nearestHeavy = { distance, point, intensity };
}

function scanTile(
  tally: Tally,
  params: { tile: TileAddress; radar: Buffer; mask: Buffer; center: GeoPoint; radiusNm: number },
) {
  for (let py = 0; py < TILE_SIZE_PX; py += 1) {
    for (let px = 0; px < TILE_SIZE_PX; px += 1) {
      const point = pixelCenter(params.tile, px, py);
      const distance = distanceNm(params.center, point);
      if (distance > params.radiusNm) continue;
      tally.inside += 1;
      const offset = (py * TILE_SIZE_PX + px) * 4;
      if (isUncovered(params.mask, offset)) continue;
      tally.covered += 1;
      const echo = classifyPixel(params.radar, offset);
      if (echo.kind === "echo") recordEcho(tally, { point, distance, echo });
      else if (echo.kind === "unclassified") tally.unclassified += 1;
    }
  }
}

function locate(center: GeoPoint, found: Tally["nearest"]): EchoLocation | null {
  if (!found) return null;
  return {
    distanceNm: round(found.distance, 1),
    bearingDeg: Math.round(initialBearingDeg(center, found.point)),
    intensity: found.intensity,
  };
}

function toResult(
  tally: Tally,
  input: CheckPrecipitationInput,
  frameTimeUtc: string,
): PrecipitationResult {
  const center = { latitude: input.latitude, longitude: input.longitude };
  const share = (count: number, total: number) =>
    total === 0 ? 0 : round((count / total) * 100, 1);
  const intensityPct = Object.fromEntries(
    ECHO_INTENSITIES.map((intensity) => [
      intensity,
      share(tally.intensity[intensity], tally.covered),
    ]),
  ) as Record<EchoIntensity, number>;
  const notes: string[] = [];
  if (tally.covered === 0)
    notes.push(
      "No weather radar covers this area: absence of echoes says nothing about precipitation.",
    );
  else if (share(tally.covered, tally.inside) < 100)
    notes.push("Radar covers only part of the area; the shares refer to the covered part.");
  return {
    frameTimeUtc,
    latitude: input.latitude,
    longitude: input.longitude,
    radiusNm: input.radiusNm,
    radarCoveragePct: share(tally.covered, tally.inside),
    hasPrecipitation: tally.echo + tally.unclassified > 0,
    precipitationPct: share(tally.echo + tally.unclassified, tally.covered),
    intensityPct,
    snowPct: share(tally.snow, tally.covered),
    unclassifiedPct: share(tally.unclassified, tally.covered),
    maxReflectivityDbz: tally.maxDbz,
    maxIntensity: tally.maxDbz === null ? null : echoIntensity(tally.maxDbz),
    nearestPrecipitation: locate(center, tally.nearest),
    nearestHeavyPrecipitation: locate(center, tally.nearestHeavy),
    notes,
    attribution: RAINVIEWER_ATTRIBUTION,
  };
}

/** Radar echoes within a radius of a point, from the latest RainViewer composite. */
export async function checkPrecipitation(
  input: CheckPrecipitationInput,
): Promise<PrecipitationResult> {
  const center = { latitude: input.latitude, longitude: input.longitude };
  const frame = await latestRadarFrame();
  const tiles = tilesCoveringCircle(center, input.radiusNm, ZOOM);
  const images = await Promise.all(
    tiles.map(async (tile) => {
      const [radar, mask] = await Promise.all([
        fetchRadarTile(frame, tile),
        fetchCoverageTile(frame, tile),
      ]);
      return { tile, radar, mask };
    }),
  );
  const tally = emptyTally();
  for (const image of images) scanTile(tally, { ...image, center, radiusNm: input.radiusNm });
  return toResult(tally, input, frame.timeUtc);
}
