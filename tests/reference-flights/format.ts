// The reference-flight file format (docs/reference-flights.md): one flight per JSON file in
// tests/reference-flights/flights/, with the inputs a plan needs and the figures to compare.
// Objects are strict, so a key the format does not have (a registration, a pilot's name) is an error.

import { z } from "zod";

/** The figures the runner can measure (runner.ts says which pure tool gives each). */
export const FIGURES = [
  "routeDistanceNm",
  "directDistanceNm",
  "flightTimeMin",
  "tripFuelLbs",
  "contingencyFuelLbs",
  "finalReserveFuelLbs",
] as const;
export type Figure = (typeof FIGURES)[number];

const text = z.string().trim().min(1);
const source = text.describe("Where these figures come from: a document and its section or page");
const icao = z.string().regex(/^[A-Z0-9]{3,4}$/, "an ICAO code in capitals, e.g. LGAV");
const positive = z.number().positive();
const elevationFt = z.number().nullable().describe("Feet MSL; needed with climb or descent");

const routePoint = z.strictObject({
  identifier: z.string().regex(/^[A-Z0-9]{1,12}$/, "a name in capitals, e.g. SIGFO"),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  via: z
    .string()
    .regex(/^[A-Z0-9]{2,7}$/, "an airway designator or DCT")
    .optional(),
});

const phase = z.strictObject({
  tasKt: positive,
  rateFpm: positive,
  fuelFlowPph: positive.optional(),
});

const performance = z.strictObject({
  source,
  cruise: z.strictObject({ tasKt: positive, fuelFlowPph: positive.optional() }),
  climb: phase.optional(),
  descent: phase.optional(),
});

const windLevel = z.strictObject({
  altitudeFt: z.number().min(0),
  directionDeg: z.number().min(0).max(360),
  speedKt: z.number().min(0),
  temperatureC: z.number().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

const inputs = z.strictObject({
  departureIcao: icao,
  destinationIcao: icao,
  aircraftType: z.string().regex(/^[A-Z0-9]{2,4}$/, "an ICAO type designator, e.g. DA40"),
  cruiseAltitudeFt: positive,
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "a year and month, e.g. 2026-12; never a day"),
  departureTimeOfDayUtc: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "a time of day, e.g. 08:00")
    .nullable(),
  departureElevationFt: elevationFt,
  destinationElevationFt: elevationFt,
  route: z.strictObject({ source, points: z.array(routePoint).min(2).max(200) }),
  performance: performance.nullable(),
  winds: z.strictObject({ source, levels: z.array(windLevel).min(1).max(400) }).nullable(),
  reserves: z
    .strictObject({
      source,
      contingencyPercent: z.number().min(0).optional(),
      finalReserveMin: z.number().min(0).optional(),
    })
    .nullable(),
});

/** A figure to compare: the value, how far the plan may be from it, and where the value comes from. */
const compared = z.strictObject({
  value: z.number(),
  tolerance: z.number().min(0).describe("Largest accepted difference, in the figure's own unit"),
  source,
  note: text.optional(),
});
/** A figure with no expected value: null, and a note that says why. Nothing is compared. */
const notCompared = z.strictObject({ value: z.null(), note: text });
const expectation = z.union([compared, notCompared]);
export type Expectation = z.output<typeof expectation>;

const expected = z.strictObject(
  Object.fromEntries(FIGURES.map((figure) => [figure, expectation])) as Record<
    Figure,
    typeof expectation
  >,
);

const endsOf = (flight: z.output<typeof inputs>) => {
  const { points } = flight.route;
  return [points[0]?.identifier, points[points.length - 1]?.identifier];
};

export const referenceFlight = z.strictObject({
  formatVersion: z.literal(1),
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lower case with hyphens; also the file name"),
  title: text,
  source: source.describe("Where the flight comes from"),
  notes: z.array(text).describe("What is missing from the inputs, and anything a reader must know"),
  inputs: inputs.refine(
    (flight) =>
      endsOf(flight)[0] === flight.departureIcao && endsOf(flight)[1] === flight.destinationIcao,
    {
      error: "route.points starts at departureIcao and ends at destinationIcao",
      path: ["route", "points"],
    },
  ),
  expected,
});
export type ReferenceFlight = z.output<typeof referenceFlight>;
