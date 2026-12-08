// find_cvfr_route: Israeli domestic VFR route through the published CVFR corridors (IAA AIP),
// leg by leg (search/cvfr-route.ts). Airports join a corridor point by a direct leg; a leg with no
// corridor path is flown direct.

import { isInsideIlFir } from "../../../data/vfr-waypoints-il";
import { findCvfrPath } from "../search/cvfr-route";
import { navigationMetadata, staleDataNotes, type NavigationMetadata } from "../shared/provenance";
import { resolveRoute } from "../shared/resolve-point";
import {
  magneticNotes,
  routeLeg,
  totalDistanceNm,
  type RouteLegOutput,
  type RoutePoint,
} from "../shared/route-legs";
import type { FindCvfrRouteInput } from "./schema";

export interface CvfrRouteResult {
  /** The route's points in order, space-separated. */
  routeString: string;
  legs: RouteLegOutput[];
  waypoints: RoutePoint[];
  totalDistanceNm: number;
  /** True when at least one leg had no corridor path and is flown direct. */
  isDirectFallback: boolean;
  notes: string[];
  metadata: NavigationMetadata;
}

interface PlannedLeg {
  from: RoutePoint;
  to: RoutePoint;
  via: "CVFR" | "DCT";
  alongNm?: number;
}

const point = ({ identifier, latitude, longitude }: RoutePoint): RoutePoint => ({
  identifier,
  latitude,
  longitude,
});

/** Corridor legs between two consecutive points, with direct joins; null when there is no path. */
function legsBetween(from: RoutePoint, to: RoutePoint): PlannedLeg[] | null {
  const found = findCvfrPath(from, to);
  if (!found) return null;
  const { nodes, corridorNm } = found.path;
  const legs: PlannedLeg[] = [];
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (first && found.joinFromNm > 0) legs.push({ from, to: first, via: "DCT" });
  nodes.slice(1).forEach((node, index) => {
    const previous = nodes[index];
    if (previous) legs.push({ from: previous, to: node, via: "CVFR", alongNm: corridorNm[index] });
  });
  if (last && found.joinToNm > 0) legs.push({ from: last, to, via: "DCT" });
  return legs;
}

function checkInsideFir(points: readonly RoutePoint[]): void {
  const outside = points.filter((candidate) => !isInsideIlFir(candidate));
  if (outside.length > 0) {
    throw new Error(
      `${outside.map((candidate) => candidate.identifier).join(", ")} ${outside.length > 1 ? "are" : "is"} outside the Israeli FIR (LLLL). CVFR routes are Israeli domestic VFR only; for IFR use find_enroute_route.`,
    );
  }
}

export async function findCvfrRoute(
  input: FindCvfrRouteInput,
  date = new Date(),
): Promise<CvfrRouteResult> {
  const { points, notes } = await resolveRoute(input.waypoints, { includeCvfr: true });
  checkInsideFir(points);
  const planned: PlannedLeg[] = [];
  let isDirectFallback = false;
  for (const [index, to] of points.entries()) {
    const from = points[index - 1];
    if (!from) continue;
    const legs = legsBetween(from, to);
    if (!legs) {
      notes.push(
        `No CVFR corridor path from ${from.identifier} to ${to.identifier}; that leg is flown direct (DCT).`,
      );
      isDirectFallback = true;
    }
    planned.push(...(legs ?? [{ from, to, via: "DCT" }]));
  }
  const legs = planned.map((leg) => routeLeg(leg, { name: leg.via, alongNm: leg.alongNm }, date));
  const waypoints = planned[0]
    ? [point(planned[0].from), ...planned.map((leg) => point(leg.to))]
    : [];
  const metadata = navigationMetadata(["cvfr", "airports"]);
  return {
    routeString: waypoints.map((waypoint) => waypoint.identifier).join(" "),
    legs,
    waypoints,
    totalDistanceNm: totalDistanceNm(legs),
    isDirectFallback,
    notes: [
      ...notes,
      "CVFR legs follow the published corridor; distanceNm is measured along it. Check altitudes, reporting and frequencies on the IAA VFR chart.",
      ...magneticNotes(date),
      ...staleDataNotes(metadata),
    ],
    metadata,
  };
}
