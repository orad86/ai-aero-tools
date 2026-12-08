import { distanceToCoastNm, isOverLand } from "../../../utils/land-mask";
import { distanceNm, intermediatePoint, round, type GeoPoint } from "../../../utils/geodesy";
import { legPairs, routeLengthNm } from "../shared/route";
import type { RoutePoint } from "../shared/schemas";
import type { DetectOverwaterSegmentsInput } from "./schema";
import { seaLabel } from "./sea-labels";

/** Sample spacing along each leg. */
const SAMPLE_SPACING_NM = 5;
/** Search radius for distance to the coast; anything farther is reported as this. */
const MAX_COAST_SEARCH_NM = 500;
/** Beyond this distance from land, check life-raft carriage (cf. 14 CFR 91.509, 135.167). */
const LIFE_RAFT_CHECK_NM = 50;
/** Beyond this distance from land (about 60 min at 180 kt), check extended-overwater / ETOPS rules. */
const ETOPS_CHECK_NM = 180;

export interface OverwaterSegment {
  start: GeoPoint;
  startIdentifier?: string;
  end: GeoPoint;
  endIdentifier?: string;
  distanceNm: number;
  waterBody: string;
  /** Farthest point of the segment from the coast, nautical miles (searched up to 500). */
  maxDistanceFromLandNm: number;
}

export interface OverwaterResult {
  hasOverwaterSegments: boolean;
  segments: OverwaterSegment[];
  totalOverwaterDistanceNm: number;
  totalDistanceNm: number;
  percentOverwater: number;
  maxDistanceFromLandNm: number;
  requiresLifeRaftCheck: boolean;
  requiresEtopsCheck: boolean;
  recommendations: string[];
}

interface Interval {
  start: GeoPoint;
  end: GeoPoint;
  middle: GeoPoint;
  lengthNm: number;
  fromIdentifier?: string;
  toIdentifier?: string;
}

/** Cuts each leg into equal intervals of at most SAMPLE_SPACING_NM along the great circle. */
function intervalsOf(route: readonly RoutePoint[]): Interval[] {
  const intervals: Interval[] = [];
  for (const [from, to] of legPairs(route)) {
    const legNm = distanceNm(from, to);
    const count = Math.max(1, Math.ceil(legNm / SAMPLE_SPACING_NM));
    for (let step = 0; step < count; step++) {
      intervals.push({
        start: intermediatePoint(from, to, step / count),
        end: intermediatePoint(from, to, (step + 1) / count),
        middle: intermediatePoint(from, to, (step + 0.5) / count),
        lengthNm: legNm / count,
        fromIdentifier: from.identifier,
        toIdentifier: to.identifier,
      });
    }
  }
  return intervals;
}

function startSegment(interval: Interval): OverwaterSegment {
  return {
    start: interval.start,
    startIdentifier: interval.fromIdentifier,
    end: interval.end,
    distanceNm: 0,
    waterBody: seaLabel(interval.middle.latitude, interval.middle.longitude),
    maxDistanceFromLandNm: 0,
  };
}

/**
 * Tests each interval's midpoint against the land mask and joins consecutive water intervals.
 * The intervals partition the route, so overwater distance never exceeds route distance.
 * The land mask must be loaded (loadLandMask) first.
 */
export function findWaterSegments(route: readonly RoutePoint[]): OverwaterSegment[] {
  const segments: OverwaterSegment[] = [];
  let current: OverwaterSegment | null = null;
  for (const interval of intervalsOf(route)) {
    const { latitude, longitude } = interval.middle;
    if (isOverLand(latitude, longitude)) {
      current = null;
      continue;
    }
    if (!current) {
      current = startSegment(interval);
      segments.push(current);
    }
    current.end = interval.end;
    current.endIdentifier = interval.toIdentifier;
    current.distanceNm += interval.lengthNm;
    const fromCoastNm = distanceToCoastNm(latitude, longitude, MAX_COAST_SEARCH_NM);
    current.maxDistanceFromLandNm = Math.max(current.maxDistanceFromLandNm, fromCoastNm);
  }
  return segments;
}

function rounded(segment: OverwaterSegment): OverwaterSegment {
  const point = (p: GeoPoint) => ({
    latitude: round(p.latitude, 3),
    longitude: round(p.longitude, 3),
  });
  return {
    ...segment,
    start: point(segment.start),
    end: point(segment.end),
    distanceNm: round(segment.distanceNm, 1),
    maxDistanceFromLandNm: round(segment.maxDistanceFromLandNm),
  };
}

function recommendationsFor(farthestNm: number, hasSegments: boolean): string[] {
  const advice: string[] = [];
  if (farthestNm > ETOPS_CHECK_NM)
    advice.push("Extended-overwater / ETOPS rules may apply: check distance to adequate airports.");
  if (farthestNm > LIFE_RAFT_CHECK_NM)
    advice.push("Life rafts and survival equipment may be required this far from land.");
  if (hasSegments) {
    advice.push("Work out the point of equal time and point of no return for the crossing.");
    advice.push("Carry life jackets and check long-range communication.");
  }
  return advice;
}

/** Planning aid on Natural Earth 1:50m coastlines (~1 km); not a regulatory determination. */
export function detectOverwaterSegments(input: DetectOverwaterSegmentsInput): OverwaterResult {
  const totalNm = routeLengthNm(input.routePoints);
  const segments = findWaterSegments(input.routePoints).filter(
    (segment) => segment.distanceNm >= input.minWaterDistanceNm,
  );
  const overwaterNm = segments.reduce((sum, segment) => sum + segment.distanceNm, 0);
  const farthestNm = Math.max(0, ...segments.map((segment) => segment.maxDistanceFromLandNm));
  return {
    hasOverwaterSegments: segments.length > 0,
    segments: segments.map(rounded),
    totalOverwaterDistanceNm: round(overwaterNm, 1),
    totalDistanceNm: round(totalNm, 1),
    percentOverwater: totalNm > 0 ? round((overwaterNm / totalNm) * 100, 1) : 0,
    maxDistanceFromLandNm: round(farthestNm),
    requiresLifeRaftCheck: farthestNm > LIFE_RAFT_CHECK_NM,
    requiresEtopsCheck: farthestNm > ETOPS_CHECK_NM,
    recommendations: recommendationsFor(farthestNm, segments.length > 0),
  };
}
