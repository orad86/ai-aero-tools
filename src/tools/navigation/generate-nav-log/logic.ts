// generate_nav_log: plans the main route and the optional alternate (plan.ts) and adds up the fuel.

import { round } from "../../../utils/geodesy";
import { navigationMetadata, type NavigationMetadata } from "../shared/provenance";
import { magneticNotes } from "../shared/route-legs";
import {
  planRoute,
  type NavLogLeg,
  type PlannedRoute,
  type PlanSpec,
  type ProfilePoint,
  type RouteTotals,
} from "./plan";
import type { GenerateNavLogInput } from "./schema";
import type { CruiseSegmentSpec } from "./steps";

/** Fuel the plan needs, lbs. A reserve not asked for is null and not added. Taxi fuel is not included. */
export interface FuelSummary {
  tripLbs: number;
  contingencyLbs: number | null;
  alternateLbs: number | null;
  finalReserveLbs: number | null;
  /** Trip + contingency + alternate + final reserve. */
  requiredLbs: number;
  onboardLbs: number | null;
  /** On board − required; negative when short. */
  extraLbs: number | null;
}

export interface NavLogRoute {
  routeString: string;
  cruiseAltitudeFt: number;
  legs: NavLogLeg[];
  profile: { topOfClimb: ProfilePoint | null; topOfDescent: ProfilePoint | null };
  totals: RouteTotals;
}

export interface NavLogResult extends NavLogRoute {
  departure: string;
  destination: string;
  aircraftType: string | null;
  /** The cruise figures planned with, and the power setting they are for. */
  cruise: { tasKt: number; fuelFlowPph: number | null; powerSetting: string | null };
  departureTimeUtc: string | null;
  fuel: FuelSummary | null;
  alternate: (NavLogRoute & { airport: string }) | null;
  notes: string[];
  metadata: NavigationMetadata;
}

/** Each cruise segment's start as an index into routePoints, in route order, inside the route. */
function cruiseSegmentsOf(input: GenerateNavLogInput): CruiseSegmentSpec[] {
  const ids = input.routePoints.map((point) => point.identifier);
  let after = 0;
  return (input.cruiseSegments ?? []).map(({ fromWaypoint, ...segment }) => {
    const index = ids.indexOf(fromWaypoint, after + 1);
    if (index < 0 || index >= ids.length - 1)
      throw new Error(
        `cruiseSegments: ${fromWaypoint} is not a route point after ${ids[after] ?? ""} and before the destination; name a point of routePoints, in route order.`,
      );
    after = index;
    return { ...segment, pointIndex: index };
  });
}

function mainSpec(input: GenerateNavLogInput, date: Date): PlanSpec {
  const { climb, descent, departureElevationFt, destinationElevationFt } = input;
  return {
    points: input.routePoints,
    cruiseAltitudeFt: input.cruiseAltitudeFt,
    cruise: input.cruise,
    cruiseSegments: cruiseSegmentsOf(input),
    climb:
      climb && departureElevationFt !== undefined
        ? { ...climb, fromFt: departureElevationFt }
        : undefined,
    descent:
      descent && destinationElevationFt !== undefined
        ? { ...descent, toFt: destinationElevationFt }
        : undefined,
    winds: input.winds,
    start: {
      time: input.departureTimeUtc ? new Date(input.departureTimeUtc) : null,
      fuelLbs: input.fuelOnboardLbs ?? null,
    },
    date,
  };
}

function alternateSpec(input: GenerateNavLogInput, main: PlanSpec, end: PlannedRoute["end"]) {
  const { alternate } = input;
  const destination = input.routePoints[input.routePoints.length - 1];
  if (!alternate || !destination) return null;
  const { climb, descent } = main;
  const elevation = alternate.elevationFt;
  return {
    ...main,
    points: [destination, ...alternate.routePoints],
    cruiseAltitudeFt: alternate.cruiseAltitudeFt,
    cruiseSegments: undefined,
    climb:
      climb && input.destinationElevationFt !== undefined
        ? { ...climb, fromFt: input.destinationElevationFt }
        : undefined,
    descent: descent && elevation !== undefined ? { ...descent, toFt: elevation } : undefined,
    start: { time: end.time, fuelLbs: end.fuelLbs },
  };
}

/** Contingency (percent of trip) and final reserve (minutes at cruise flow), null when not asked for. */
function reserveFuel(input: GenerateNavLogInput, tripLbs: number, flowPph: number) {
  const { contingencyPercent, finalReserveMin } = input.reserves ?? {};
  return {
    contingencyLbs: contingencyPercent === undefined ? null : (tripLbs * contingencyPercent) / 100,
    finalReserveLbs: finalReserveMin === undefined ? null : (flowPph * finalReserveMin) / 60,
  };
}

const rounded = (value: number | null) => (value === null ? null : round(value, 1));

function fuelSummary(
  input: GenerateNavLogInput,
  main: PlannedRoute,
  alternate: PlannedRoute | null,
): FuelSummary | null {
  const tripLbs = main.totals.fuelBurnLbs;
  const flowPph = input.cruise.fuelFlowPph;
  if (tripLbs === null || flowPph === undefined) return null;
  const { contingencyLbs, finalReserveLbs } = reserveFuel(input, tripLbs, flowPph);
  const alternateLbs = alternate?.totals.fuelBurnLbs ?? null;
  const requiredLbs = [contingencyLbs, alternateLbs, finalReserveLbs].reduce<number>(
    (sum, value) => sum + (value ?? 0),
    tripLbs,
  );
  const onboardLbs = input.fuelOnboardLbs ?? null;
  return {
    tripLbs,
    contingencyLbs: rounded(contingencyLbs),
    alternateLbs: rounded(alternateLbs),
    finalReserveLbs: rounded(finalReserveLbs),
    requiredLbs: round(requiredLbs, 1),
    onboardLbs,
    extraLbs: onboardLbs === null ? null : round(onboardLbs - requiredLbs, 1),
  };
}

function windNotes(winds: GenerateNavLogInput["winds"]): string[] {
  if (!winds)
    return [
      "No winds given: ground speed equals TAS.",
      "No temperatures given: no OAT or ISA deviation.",
    ];
  return [
    winds.some((level) => level.latitude !== undefined)
      ? "Winds by position: each leg uses the forecast position nearest its midpoint."
      : "",
    winds.some((level) => level.temperatureC !== undefined)
      ? "ISA deviation takes the altitude as pressure altitude."
      : "No temperatures given: no OAT or ISA deviation.",
  ];
}

function profileNotes(input: GenerateNavLogInput): string[] {
  return [
    input.climb ? "" : "No climb performance given: the log starts at cruise altitude.",
    input.descent ? "" : "No descent performance given: the log ends at cruise altitude.",
    input.climb || input.descent
      ? "Climb and descent use the wind at the middle of the climb or descent and constant rates."
      : "",
    ...windNotes(input.winds),
    input.cruiseSegments
      ? `Cruise segments from ${input.cruiseSegments.map((segment) => segment.fromWaypoint).join(", ")}: each level change is taken as instant at the point (its climb fuel is not planned).`
      : "",
    input.routePoints.some((point) => point.via === "CVFR")
      ? "Distances are great circles between the points, not CVFR corridor lengths."
      : "",
  ].filter((note) => note !== "");
}

function fuelNotes(input: GenerateNavLogInput, fuel: FuelSummary | null): string[] {
  if (!fuel) return ["No fuel flow given: no fuel figures."];
  const left = [
    fuel.contingencyLbs === null ? "contingency" : "",
    fuel.finalReserveLbs === null ? "final reserve" : "",
    input.alternate ? "" : "alternate",
    "taxi fuel",
  ].filter((item) => item !== "");
  const notes = [`Required fuel leaves out: ${left.join(", ")}.`];
  if (fuel.extraLbs !== null && fuel.extraLbs < 0) {
    notes.push(`Fuel on board is ${String(-fuel.extraLbs)} lbs less than the required fuel.`);
  }
  return notes;
}

function routeOutput(plan: PlannedRoute, cruiseAltitudeFt: number): NavLogRoute {
  return {
    routeString: plan.routeString,
    cruiseAltitudeFt,
    legs: plan.legs,
    profile: { topOfClimb: plan.topOfClimb, topOfDescent: plan.topOfDescent },
    totals: plan.totals,
  };
}

const identifierAt = (points: readonly { identifier: string }[], index: number): string =>
  points[index < 0 ? points.length + index : index]?.identifier ?? "";

/** The alternate planned from where the main route ends, or null without one. */
function planAlternate(input: GenerateNavLogInput, spec: PlanSpec, main: PlannedRoute) {
  const altSpec = alternateSpec(input, spec, main.end);
  if (!altSpec) return null;
  const plan = planRoute(altSpec);
  return {
    plan,
    output: {
      airport: identifierAt(altSpec.points, -1),
      ...routeOutput(plan, altSpec.cruiseAltitudeFt),
    },
  };
}

function allNotes(
  input: GenerateNavLogInput,
  plans: { isWindClamped: boolean; fuel: FuelSummary | null },
  date: Date,
): string[] {
  return [
    ...profileNotes(input),
    ...(plans.isWindClamped
      ? ["Altitudes beyond the given wind levels use the nearest level."]
      : []),
    ...fuelNotes(input, plans.fuel),
    ...magneticNotes(date),
  ];
}

export function generateNavLog(input: GenerateNavLogInput, now = new Date()): NavLogResult {
  const date = input.departureTimeUtc ? new Date(input.departureTimeUtc) : now;
  const spec = mainSpec(input, date);
  const main = planRoute(spec);
  const alternate = planAlternate(input, spec, main);
  const alternatePlan = alternate ? alternate.plan : null;
  const fuel = fuelSummary(input, main, alternatePlan);
  const isWindClamped = [main, alternatePlan].some((plan) => plan?.isWindClamped === true);
  return {
    departure: identifierAt(input.routePoints, 0),
    destination: identifierAt(input.routePoints, -1),
    aircraftType: input.aircraftType ?? null,
    cruise: {
      tasKt: input.cruise.tasKt,
      fuelFlowPph: input.cruise.fuelFlowPph ?? null,
      powerSetting: input.cruise.powerSetting ?? null,
    },
    departureTimeUtc: input.departureTimeUtc ?? null,
    ...routeOutput(main, input.cruiseAltitudeFt),
    fuel,
    alternate: alternate ? alternate.output : null,
    notes: allNotes(input, { isWindClamped, fuel }, date),
    metadata: navigationMetadata([]),
  };
}
