// Plans a reference flight (format.ts) with the pure tools and compares the plan with the file's
// expected figures. render_route_map (no basemap) gives the distances and generate_nav_log the time
// and fuel: both take all their data as arguments, so nothing here reads a live service or a key.
// A figure whose inputs the file does not have is reported as not measured, never estimated.

import { generateNavLogTool } from "../../src/tools/navigation";
import type { ToolResult } from "../../src/tools/define-tool";
import { renderRouteMapTool } from "../../src/tools/visualization";
import { FIGURES, type Figure, type ReferenceFlight } from "./format";

/** The value the plan gives, or null and why it could not be measured. */
export type Measured = { value: number; reason?: undefined } | { value: null; reason: string };

export type Status = "pass" | "fail" | "notMeasured" | "noExpectation";

export interface FigureResult {
  figure: Figure;
  status: Status;
  expected: number | null;
  tolerance: number | null;
  found: number | null;
  /** One line a person can act on. */
  message: string;
}

type Points = ReferenceFlight["inputs"]["route"]["points"];

async function dataOf<T>(flightId: string, tool: string, call: Promise<ToolResult<T>>): Promise<T> {
  const result = await call;
  if (!result.success)
    throw new Error(`${flightId}: ${tool} could not plan the flight: ${result.error}`);
  return result.data;
}

async function distanceNm(flightId: string, routePoints: Points): Promise<number> {
  const map = await dataOf(
    flightId,
    "render_route_map",
    renderRouteMapTool.execute({ routePoints, includeBasemap: false }),
  );
  return map.totalDistanceNm;
}

/** The first of the month: the file holds no day. No compared figure depends on the date. */
const departureTimeUtc = ({ month, departureTimeOfDayUtc }: ReferenceFlight["inputs"]) =>
  `${month}-01T${departureTimeOfDayUtc ?? "00:00"}:00Z`;

const measured = (value: number | null | undefined, reason: string): Measured =>
  typeof value === "number" ? { value } : { value: null, reason };

async function timeAndFuel(
  flight: ReferenceFlight,
): Promise<Record<Exclude<Figure, "routeDistanceNm" | "directDistanceNm">, Measured>> {
  const { inputs } = flight;
  const { performance, reserves, winds } = inputs;
  if (!performance) {
    const missing = measured(
      null,
      "inputs.performance is null, and generate_nav_log needs a cruise TAS",
    );
    return {
      flightTimeMin: missing,
      tripFuelLbs: missing,
      contingencyFuelLbs: missing,
      finalReserveFuelLbs: missing,
    };
  }
  const log = await dataOf(
    flight.id,
    "generate_nav_log",
    generateNavLogTool.execute({
      routePoints: inputs.route.points,
      cruiseAltitudeFt: inputs.cruiseAltitudeFt,
      cruise: performance.cruise,
      climb: performance.climb,
      descent: performance.descent,
      departureElevationFt: inputs.departureElevationFt ?? undefined,
      destinationElevationFt: inputs.destinationElevationFt ?? undefined,
      winds: winds?.levels,
      departureTimeUtc: departureTimeUtc(inputs),
      reserves: reserves
        ? {
            contingencyPercent: reserves.contingencyPercent,
            finalReserveMin: reserves.finalReserveMin,
          }
        : undefined,
      aircraftType: inputs.aircraftType,
    }),
  );
  const noFlow = "inputs.performance gives no fuel flow";
  return {
    flightTimeMin: { value: log.totals.eteMin },
    tripFuelLbs: measured(log.fuel?.tripLbs, noFlow),
    contingencyFuelLbs: measured(
      log.fuel?.contingencyLbs,
      log.fuel ? "inputs.reserves gives no contingencyPercent" : noFlow,
    ),
    finalReserveFuelLbs: measured(
      log.fuel?.finalReserveLbs,
      log.fuel ? "inputs.reserves gives no finalReserveMin" : noFlow,
    ),
  };
}

/** Every figure of the flight as the pure tools plan it. */
export async function measure(flight: ReferenceFlight): Promise<Record<Figure, Measured>> {
  const { points } = flight.inputs.route;
  const ends = [points[0], points[points.length - 1]].filter((point) => point !== undefined);
  return {
    routeDistanceNm: { value: await distanceNm(flight.id, points) },
    directDistanceNm: { value: await distanceNm(flight.id, ends) },
    ...(await timeAndFuel(flight)),
  };
}

/** 0.30000000000000004 is not out of a tolerance of 0.3. */
const FLOAT_SLACK = 1e-9;

function compareFigure(flight: ReferenceFlight, figure: Figure, found: Measured): FigureResult {
  const want = flight.expected[figure];
  const base = { figure, found: found.value };
  if (want.value === null)
    return {
      ...base,
      status: "noExpectation",
      expected: null,
      tolerance: null,
      message: `${figure}: no expected figure (${want.note})`,
    };
  const { value: expected, tolerance } = want;
  const range = `expected ${String(expected)}, tolerance ± ${String(tolerance)}`;
  if (found.value === null)
    return {
      ...base,
      status: "notMeasured",
      expected,
      tolerance,
      message: `${figure}: could not measure (${found.reason}); ${range}`,
    };
  const off = Math.abs(found.value - expected);
  const isWithin = off <= tolerance + FLOAT_SLACK;
  return {
    ...base,
    status: isWithin ? "pass" : "fail",
    expected,
    tolerance,
    message: isWithin
      ? `${figure}: ${range}, found ${String(found.value)}`
      : `${figure} is out of tolerance: ${range}, found ${String(found.value)} (off by ${String(Number(off.toFixed(3)))})`,
  };
}

/** One result per figure, in the order of FIGURES. */
export function compare(flight: ReferenceFlight, found: Record<Figure, Measured>): FigureResult[] {
  return FIGURES.map((figure) => compareFigure(flight, figure, found[figure]));
}

export async function runReferenceFlight(flight: ReferenceFlight): Promise<FigureResult[]> {
  return compare(flight, await measure(flight));
}

/** The messages of the figures out of tolerance: empty when the flight passes. */
export const failuresOf = (results: readonly FigureResult[]): string[] =>
  results.filter((result) => result.status === "fail").map((result) => result.message);
