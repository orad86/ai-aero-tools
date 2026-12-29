// find_enroute_route: shortest airway route through the given points, leg by leg, over the bundled
// airway graph (search/airway-route.ts). A leg the graph cannot connect is flown direct. Countries to
// avoid are kept out of the search (avoid.ts); the countries overflown are listed.

import { countriesCrossed, loadCountries, type CountryCrossing } from "../../../utils/countries";
import { findAirwayRoute, type AirwayFilters, type RouteLeg } from "../search/airway-route";
import { navigationMetadata, staleDataNotes, type NavigationMetadata } from "../shared/provenance";
import { resolveRoute, type ResolvedPoint } from "../shared/resolve-point";
import {
  icaoRouteString,
  magneticNotes,
  routeLeg,
  totalDistanceNm,
  type RouteLegOutput,
  type RoutePoint,
} from "../shared/route-legs";
import { cruiseLevelFt } from "../shared/flight-levels";
import { AIRWAY_LIMITS_NOTE, FREE_ROUTE_NOTE } from "../shared/schema";
import { avoidanceFor, checkLegs, checkPoints } from "./avoid";
import type { FindEnrouteRouteInput } from "./schema";

export interface EnrouteRouteResult {
  /** ICAO Item 15 style: point, airway or DCT, point; starts and ends with the given ends. */
  routeString: string;
  legs: RouteLegOutput[];
  /** Every point along the route in order, airway fixes included. */
  waypoints: RoutePoint[];
  totalDistanceNm: number;
  /** True when at least one leg had no airway path and is flown direct. */
  isDirectFallback: boolean;
  /** Countries whose land the route overflies, in order (not FIRs). */
  countriesCrossed: CountryCrossing[];
  notes: string[];
  metadata: NavigationMetadata;
}

/**
 * A leg to or from a lat/long point, neither end an airport: an oceanic track or random-route segment,
 * flown direct as cleared (not a fallback).
 */
const isOceanicLeg = ({ from, to }: { from: ResolvedPoint; to: ResolvedPoint }): boolean =>
  (from.kind === "coordinates" || to.kind === "coordinates") &&
  from.kind !== "airport" &&
  to.kind !== "airport";

/** Airway (or direct fallback) legs between two consecutive points. */
async function legsBetween(
  ends: { from: ResolvedPoint; to: ResolvedPoint },
  filters: AirwayFilters,
  notes: string[],
): Promise<{ legs: RouteLeg[]; isDirect: boolean }> {
  if (isOceanicLeg(ends)) return { legs: [{ ...ends, airway: null }], isDirect: false };
  const result = await findAirwayRoute(ends.from, ends.to, filters);
  // Only join legs and no airway (two oceanic points, say): fly the given points direct rather
  // than through the fixes the joins happened to touch.
  if (result.legs?.every((leg) => leg.airway === null))
    return { legs: [{ ...ends, airway: null }], isDirect: true };
  if (result.legs) {
    notes.push(...result.notes);
    return { legs: result.legs, isDirect: result.hasDirectGap };
  }
  notes.push(
    `${ends.from.identifier} to ${ends.to.identifier} is flown direct (DCT): ${result.notes.join(" ")}`,
  );
  return { legs: [{ ...ends, airway: null }], isDirect: true };
}

/** Legs through every point in order. */
async function routeThrough(
  points: readonly ResolvedPoint[],
  filters: AirwayFilters,
  notes: string[],
): Promise<{ legs: RouteLeg[]; isDirectFallback: boolean }> {
  const legs: RouteLeg[] = [];
  let isDirectFallback = false;
  for (const [index, to] of points.entries()) {
    const from = points[index - 1];
    if (!from) continue;
    const between = await legsBetween({ from, to }, filters, notes);
    legs.push(...between.legs);
    isDirectFallback ||= between.isDirect;
  }
  return { legs, isDirectFallback };
}

function waypointsOf(legs: readonly RouteLeg[]): RoutePoint[] {
  const first = legs[0];
  if (!first) return [];
  const points = [first.from, ...legs.map((leg) => leg.to)];
  return points.map(({ identifier, latitude, longitude }) => ({ identifier, latitude, longitude }));
}

export async function findEnrouteRoute(
  input: FindEnrouteRouteInput,
  date = new Date(),
): Promise<EnrouteRouteResult> {
  const { points, notes } = await resolveRoute(input.waypoints, { includeAirwayGraph: true });
  await loadCountries();
  const avoidance = avoidanceFor(input.avoidCountries, input.avoidBufferNm);
  if (avoidance) checkPoints(points, avoidance);
  const filters: AirwayFilters = {
    cruiseAltitudeFt: input.cruiseAltitudeFt ?? cruiseLevelFt(input.cruiseLevel) ?? undefined,
    airwayTypes: input.airwayTypes,
    avoid: avoidance?.mask,
  };
  const { legs, isDirectFallback } = await routeThrough(points, filters, notes);
  if (avoidance) checkLegs(legs, avoidance);
  const output = legs.map((leg) => routeLeg(leg, { name: leg.airway ?? "DCT" }, date));
  const metadata = navigationMetadata([
    "airwayGraph",
    "airwaySupplement",
    "waypoints",
    "usFixes",
    "airports",
    "countries",
  ]);
  return {
    routeString: icaoRouteString(output),
    legs: output,
    waypoints: waypointsOf(legs),
    totalDistanceNm: totalDistanceNm(output),
    isDirectFallback,
    countriesCrossed: countriesCrossed(legs),
    notes: [
      ...notes,
      ...(avoidance ? [avoidance.note] : []),
      ...(legs.some((leg) => leg.isFreeRoute) ? [FREE_ROUTE_NOTE] : []),
      AIRWAY_LIMITS_NOTE,
      ...magneticNotes(date, output),
      ...staleDataNotes(metadata),
    ],
    metadata,
  };
}
