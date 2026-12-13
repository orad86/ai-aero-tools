// Countries to stay out of, for find_enroute_route: checks the codes and the ends, gives the airway
// search its mask, and fails when the route found still crosses one (a direct leg, which the
// search cannot bend).

import { avoidMask, type AvoidMask } from "../../../utils/avoid-mask";
import { countryName } from "../../../utils/countries";
import type { RouteLeg } from "../search/airway-route";
import type { RoutePoint } from "../shared/route-legs";

export interface Avoidance {
  mask: AvoidMask;
  /** "Russia (RU), Belarus (BY)". */
  label: string;
  note: string;
}

/** The avoidance for the given codes, or null when none. Countries must be loaded. */
export function avoidanceFor(
  codes: readonly string[] | undefined,
  marginNm: number,
): Avoidance | null {
  if (!codes || codes.length === 0) return null;
  const unknown = codes.filter((code) => countryName(code) === null);
  if (unknown.length > 0)
    throw new Error(
      `Unknown country code ${unknown.join(", ")}: use ISO 3166-1 alpha-2 codes such as RU, BY, UA.`,
    );
  const label = [...new Set(codes)]
    .map((code) => `${countryName(code) ?? code} (${code})`)
    .join(", ");
  return {
    mask: avoidMask(codes, marginNm),
    label,
    note: `Avoided: ${label}, their land plus ${String(marginNm)} NM (Natural Earth de facto boundaries, not FIRs). A closure can cover a whole FIR, over the sea too: check EASA Conflict Zone Information Bulletins and FAA NOTAMs and SFARs.`,
  };
}

/** Fails when a route point lies in the avoided airspace. */
export function checkPoints(points: readonly RoutePoint[], avoidance: Avoidance): void {
  const inside = points.filter((point) => avoidance.mask.isBlocked(point));
  if (inside.length > 0)
    throw new Error(
      `${inside.map((point) => point.identifier).join(", ")} lies within the avoided airspace (${avoidance.label}). Choose points outside it, or a smaller avoidBufferNm.`,
    );
}

/** Fails when a leg of the route found crosses the avoided airspace. */
export function checkLegs(legs: readonly RouteLeg[], avoidance: Avoidance): void {
  const crossing = legs.find((leg) => avoidance.mask.crosses(leg.from, leg.to));
  if (!crossing) return;
  const via = crossing.airway ?? "direct";
  throw new Error(
    `No route found that stays out of ${avoidance.label}: the ${via} leg ${crossing.from.identifier}-${crossing.to.identifier} crosses it, and the bundled airway graph has no way around. Give intermediate waypoints that route around it.`,
  );
}
