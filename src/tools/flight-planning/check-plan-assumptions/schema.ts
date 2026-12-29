import { z } from "zod";

import { NOTAM_SOURCES } from "../../airspace/get-notams/schema";
import { icaoSchema } from "../../airspace/shared/schema";
import { degrees, feet, knots, nauticalMiles, routePoints } from "../shared/schemas";

const HOUR_MS = 3_600_000;
const MAX_WINDOW_HOURS = 48;

const label = z
  .string()
  .min(1)
  .max(200)
  .describe("The assumption in the caller's words, returned with the result");

const utcTime = (description: string) =>
  z.iso.datetime({ offset: true }).describe(`${description}, ISO 8601 UTC`);

const checkWindow = {
  fromUtc: utcTime("Start of the time it must hold, e.g. 2026-12-30T06:00:00Z"),
  toUtc: utcTime(`End of the time it must hold, at most ${String(MAX_WINDOW_HOURS)} hours later`),
};

function windowProblem({ fromUtc, toUtc }: { fromUtc: string; toUtc: string }): string | null {
  const lengthMs = Date.parse(toUtc) - Date.parse(fromUtc);
  if (lengthMs <= 0) return "toUtc must be after fromUtc";
  return lengthMs > MAX_WINDOW_HOURS * HOUR_MS
    ? `toUtc must be within ${String(MAX_WINDOW_HOURS)} hours of fromUtc`
    : null;
}

/** "8" → "08", so it compares with NOTAMs and airport data. */
const runwayDesignator = z
  .string()
  .regex(/^(0?[1-9]|[12]\d|3[0-6])[LCR]?$/)
  .transform((value) => (/^\d(?!\d)/.test(value) ? `0${value}` : value));

const weatherMinima = z.object({
  type: z.literal("weather_minima"),
  label: label.optional(),
  icao: icaoSchema,
  minCeilingFt: feet("Lowest acceptable ceiling (BKN, OVC or VV), feet above the airport", 0)
    .optional()
    .describe("Lowest acceptable ceiling (BKN, OVC or VV), feet above the airport"),
  minVisibilityM: z
    .number()
    .positive()
    .max(9999)
    .optional()
    .describe("Lowest acceptable visibility, metres"),
  ...checkWindow,
});

const runwayWind = z.object({
  type: z.literal("runway_wind"),
  label: label.optional(),
  icao: icaoSchema,
  runway: runwayDesignator.describe("Runway in the direction of use, e.g. 26 or 09L"),
  maxCrosswindKt: knots("Highest acceptable crosswind, knots", 100).optional(),
  maxTailwindKt: knots("Highest acceptable tailwind, knots", 100).optional(),
  includeGusts: z
    .boolean()
    .default(true)
    .describe("Compare the gust, when one is forecast, instead of the steady wind"),
  runwayHeadingDeg: degrees(
    "Runway heading, degrees true. Default: designator × 10 + magnetic variation",
  ).optional(),
  ...checkWindow,
});

const facilityAvailable = z.object({
  type: z.literal("facility_available"),
  label: label.optional(),
  icao: icaoSchema.describe("Location whose NOTAMs are read: the airport, or an FIR for a navaid"),
  facility: z.enum(["runway", "ils", "navaid"]),
  identifier: z
    .string()
    .regex(/^[A-Z0-9]{1,4}$/)
    .describe("Runway designator for runway and ils, e.g. 26 or 09L; ident for navaid, e.g. BGN"),
  ...checkWindow,
});

const noSigmet = z.object({
  type: z.literal("no_sigmet"),
  label: label.optional(),
  routePoints,
  altitudeFt: feet("Altitude flown along these points, feet, e.g. 36000", 0),
  verticalMarginFt: feet("Margin above and below the altitude, feet", 0).default(2000),
  corridorNm: nauticalMiles("Distance either side of the route that counts, NM", 500).default(25),
  ...checkWindow,
});

const other = z.object({
  type: z.literal("other"),
  label: label.describe("The assumption, e.g. the slot at LGAV holds; always answered unknown"),
});

const assumption = z
  .discriminatedUnion("type", [weatherMinima, runwayWind, facilityAvailable, noSigmet, other])
  .superRefine((value, context) => {
    const problem = problemOf(value);
    if (problem) context.addIssue({ code: "custom", ...problem });
  });

export type WeatherMinima = z.output<typeof weatherMinima>;
export type RunwayWind = z.output<typeof runwayWind>;
export type FacilityAvailable = z.output<typeof facilityAvailable>;
export type NoSigmet = z.output<typeof noSigmet>;
export type Assumption =
  WeatherMinima | RunwayWind | FacilityAvailable | NoSigmet | z.output<typeof other>;

interface Problem {
  message: string;
  path: string[];
}

/** What the fields can't say one by one; the first problem only. */
function problemOf(value: Assumption): Problem | null {
  if (value.type === "other") return null;
  const window = windowProblem(value);
  if (window) return { message: window, path: ["toUtc"] };
  if (value.type === "weather_minima" && (value.minCeilingFt ?? value.minVisibilityM) === undefined)
    return { message: "Give minCeilingFt, minVisibilityM or both", path: ["minCeilingFt"] };
  if (value.type === "runway_wind" && (value.maxCrosswindKt ?? value.maxTailwindKt) === undefined)
    return { message: "Give maxCrosswindKt, maxTailwindKt or both", path: ["maxCrosswindKt"] };
  return value.type === "facility_available" ? identifierProblem(value) : null;
}

function identifierProblem({ facility, identifier }: FacilityAvailable): Problem | null {
  if (facility === "navaid" || runwayDesignator.safeParse(identifier).success) return null;
  return {
    message: `identifier must be a runway designator for ${facility}, e.g. 08 or 26L`,
    path: ["identifier"],
  };
}

export const checkPlanAssumptionsInput = z.object({
  assumptions: z
    .array(assumption)
    .min(1)
    .max(20)
    .describe(
      "What the plan depends on, each with its own limits and time. weather_minima: TAF ceiling and visibility (give one limit or both); runway_wind: TAF crosswind and tailwind on a runway (one limit or both); facility_available: no NOTAM against a runway, ILS or navaid; no_sigmet: none on the route; other: anything else",
    ),
  preferredSource: z
    .enum(NOTAM_SOURCES)
    .default("auto")
    .describe("NOTAM source to try first, as in get_notams. auto = skylink first"),
});

export type CheckPlanAssumptionsInput = z.output<typeof checkPlanAssumptionsInput>;

/** The designator as NOTAMs and airport data write it, e.g. "8" → "08". */
export const normalizedDesignator = (identifier: string): string =>
  runwayDesignator.parse(identifier);
