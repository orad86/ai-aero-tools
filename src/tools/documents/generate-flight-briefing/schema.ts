// Input of generate_flight_briefing: the flight, plus the output of other public tools, each passed
// as that tool returned it. Only the fields named here are read; the rest is ignored.

import { z } from "zod";

import { EXAMPLE_FLIGHT, flightSchema } from "../shared/flight-schema";

/** Sections in document order. */
export const BRIEFING_SECTIONS = [
  "flight_summary",
  "weather",
  "notams",
  "nav_log",
  "fuel",
  "weight_balance",
  "weather_charts",
  "crew_notes",
  "flight_plan_form",
] as const;

export type BriefingSection = (typeof BRIEFING_SECTIONS)[number];

/** Largest embedded document accepted, characters (charts embed their images). */
export const MAX_EMBEDDED_HTML_CHARS = 8_000_000;

const formattedHtml = (tool: string) =>
  z.string().min(1).max(MAX_EMBEDDED_HTML_CHARS).describe(`formattedHtml from ${tool}`);

const report = z.looseObject({ raw: z.string().min(1).max(5000) });

const metarTafItem = z.looseObject({
  icao: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{4}$/)
    .transform((value) => value.toUpperCase()),
  metar: report.nullable().optional(),
  taf: report.nullable().optional(),
});

const notamsItem = z.looseObject({
  icao: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{4}$/)
    .transform((value) => value.toUpperCase()),
  source: z.string().max(100).optional(),
  isPossiblyIncomplete: z.boolean().optional(),
  notams: z
    .array(
      z.looseObject({
        id: z.string().max(100).optional(),
        qcode: z.string().max(10).nullable().optional(),
        text: z.string().min(1).max(20_000),
      }),
    )
    .max(2000),
});

const lbs = z.number().nullable().optional();

const navLog = z.looseObject({
  formattedHtml: formattedHtml("generate_nav_log"),
  totals: z.looseObject({ distanceNm: z.number(), eteMin: z.number() }).optional(),
  fuel: z
    .looseObject({
      tripLbs: lbs,
      contingencyLbs: lbs,
      alternateLbs: lbs,
      finalReserveLbs: lbs,
      requiredLbs: lbs,
      onboardLbs: lbs,
      extraLbs: lbs,
    })
    .nullable()
    .optional(),
});

const compliance = z.looseObject({
  isCompliant: z.boolean(),
  isFuelCompliant: z.boolean().optional(),
  fuelDeficitLbs: z.number().optional(),
  checks: z
    .array(
      z.looseObject({
        regulation: z.string().max(100).optional(),
        description: z.string().max(500).optional(),
        status: z.enum(["pass", "fail", "warning", "not_applicable"]),
        details: z.string().max(2000).optional(),
      }),
    )
    .max(100)
    .default([]),
  fuel: z
    .looseObject({
      tripLbs: lbs,
      contingencyLbs: lbs,
      alternateLbs: lbs,
      holdingLbs: lbs,
      reserveLbs: lbs,
      reserveMin: z.number().optional(),
      totalLbs: lbs,
    })
    .optional(),
  warnings: z.array(z.string().max(2000)).max(100).default([]),
});

const weightBalance = z.looseObject({
  formattedHtml: formattedHtml("calculate_weight_balance"),
  isWithinLimits: z.boolean().optional(),
  takeoffWeightLbs: z.number().optional(),
});

export const generateFlightBriefingInput = z.object({
  flight: flightSchema,
  metarTaf: z
    .array(metarTafItem)
    .max(4)
    .optional()
    .describe("get_metar_taf output, one per airport; airports left out are fetched"),
  notams: z
    .array(notamsItem)
    .max(4)
    .optional()
    .describe("get_notams output, one per airport; airports left out are fetched"),
  navLog: navLog.optional().describe("generate_nav_log output (its formattedHtml is embedded)"),
  compliance: compliance
    .optional()
    .describe("check_flight_compliance output (fuel and compliance section)"),
  weightBalance: weightBalance
    .optional()
    .describe("calculate_weight_balance output (its formattedHtml is embedded)"),
  weatherCharts: z
    .looseObject({ formattedHtml: formattedHtml("generate_weather_charts") })
    .optional()
    .describe("generate_weather_charts output (its formattedHtml is embedded)"),
  crewNotes: z.string().trim().min(1).max(5000).optional().describe("Free-text notes for the crew"),
  excludeSections: z
    .array(z.enum(BRIEFING_SECTIONS))
    .max(BRIEFING_SECTIONS.length)
    .default([])
    .describe("Sections to leave out"),
});

export type GenerateFlightBriefingInput = z.output<typeof generateFlightBriefingInput>;
export type MetarTafItem = z.output<typeof metarTafItem>;
export type NotamsItem = z.output<typeof notamsItem>;
export type BriefingCompliance = z.output<typeof compliance>;
export type BriefingNavLog = z.output<typeof navLog>;

export const GENERATE_FLIGHT_BRIEFING_EXAMPLE = {
  flight: EXAMPLE_FLIGHT,
  crewNotes: "Training flight: two circuits at Haifa before the full-stop landing.",
} satisfies z.input<typeof generateFlightBriefingInput>;
