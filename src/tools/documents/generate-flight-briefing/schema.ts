// Input of generate_flight_briefing: the flight, the caller's fuel plan and loading, and optionally the
// output of other public tools, each passed as that tool returned it (it wins over what the briefing
// would compute). Only the fields named here are read; the rest is ignored.

import { z } from "zod";

import { calculateWeightBalanceInput } from "../../aircraft/calculate-weight-balance/schema";
import { cruiseSegment } from "../../navigation/generate-nav-log/schema";
import { EXAMPLE_FLIGHT, flightSchema } from "../shared/flight-schema";
import { briefingCountriesCrossed, briefingOceanicTrack, briefingPet } from "./schema-oceanic";

/** Sections in document order. Every section is in the briefing unless excluded; oceanic only when its inputs are given. */
export const BRIEFING_SECTIONS = [
  "flight_summary",
  "route_summary",
  "nav_log",
  "weight_balance",
  "fuel",
  "oceanic",
  "weather",
  "weather_charts",
  "notams",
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
        startUtc: z.string().max(40).nullable().optional(),
        text: z.string().min(1).max(20_000),
      }),
    )
    .max(2000),
});

const lbs = z.number().nullable().optional();

const navLog = z.looseObject({
  formattedHtml: formattedHtml("generate_nav_log"),
  totals: z.looseObject({ distanceNm: z.number(), eteMin: z.number() }).optional(),
  cruise: z.looseObject({ fuelFlowPph: z.number().nullable().optional() }).optional(),
  fuel: z
    .looseObject({
      taxiLbs: lbs,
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
      taxiLbs: lbs,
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
  notes: z.array(z.string().max(2000)).max(100).default([]),
});

const weightBalance = z.looseObject({
  formattedHtml: formattedHtml("calculate_weight_balance"),
  isWithinLimits: z.boolean().optional(),
  takeoffWeightLbs: z.number().optional(),
});

const fuelPlan = z
  .object({
    fuelOnboardLbs: z
      .number()
      .positive()
      .max(1_000_000)
      .optional()
      .describe(
        "Fuel at takeoff, lbs. Default: loading.fuelGal, else the flight's endurance at the cruise fuel flow",
      ),
    contingencyPercent: z
      .number()
      .min(0)
      .max(20)
      .optional()
      .describe("Contingency fuel, percent of trip fuel (e.g. 5)"),
    alternateCruiseLevel: z
      .string()
      .trim()
      .regex(/^(F\d{3}|A\d{3}|S\d{4}|M\d{4})$/i, "F200, A060, S0600 or M0600")
      .transform((value) => value.toUpperCase())
      .optional()
      .describe(
        "Cruising level to the alternate, e.g. F200. Default: about 100 ft per nm of the alternate leg, not above cruiseLevel",
      ),
    finalReserveMin: z
      .number()
      .min(0)
      .max(120)
      .optional()
      .describe("Final reserve, minutes at cruise fuel flow (e.g. 30 VFR day, 45 IFR)"),
  })
  .describe("Fuel policy: fuel on board, reserves and the alternate's level");

const speed = z.number().positive().max(700);
const rate = z.number().positive().max(10_000);
const flow = z.number().positive().max(50_000);
const elevation = z.number().min(-1_500).max(15_000);

/** Overrides for the briefing's own nav log: each field given replaces the default. */
const performance = z
  .object({
    cruise: z
      .object({
        powerSetting: z
          .string()
          .trim()
          .min(1)
          .max(60)
          .optional()
          .describe("Power setting these figures are for, e.g. 65 % / 2400 rpm, LRC, M0.78"),
        tasKt: speed
          .optional()
          .describe(
            "Cruise TAS at this power setting, knots. Default: flight.cruiseTasKt / cruiseMach",
          ),
        fuelFlowPph: flow
          .optional()
          .describe(
            "Cruise fuel flow at this power setting, pph. Default: the type's typical value",
          ),
      })
      .optional(),
    climb: z
      .object({
        tasKt: speed.optional().describe("Climb TAS, knots. Default: 75 % of cruise (85 % jets)"),
        rateFpm: rate.optional().describe("Climb rate, feet per minute. Default: 1500"),
        fuelFlowPph: flow.optional().describe("Climb fuel flow, pph. Default: 1.3 × cruise"),
      })
      .optional(),
    descent: z
      .object({
        tasKt: speed.optional().describe("Descent TAS, knots. Default: 90 % of cruise (95 % jets)"),
        rateFpm: rate.optional().describe("Descent rate, feet per minute, instead of angleDeg"),
        angleDeg: z.number().min(1).max(10).optional().describe("Descent path angle. Default: 3"),
        fuelFlowPph: flow.optional().describe("Descent fuel flow, pph. Default: 0.5 × cruise"),
      })
      .refine((phase) => phase.rateFpm === undefined || phase.angleDeg === undefined, {
        error: "give rateFpm or angleDeg, not both",
        path: ["rateFpm"],
      })
      .optional(),
    cruiseSegments: z
      .array(cruiseSegment)
      .min(1)
      .max(10)
      .optional()
      .describe(
        "Step climbs, as generate_nav_log takes them: from fromWaypoint (a point of the expanded route) on, cruise at altitudeFt / tasKt / fuelFlowPph. Default: one cruise at cruiseLevel",
      ),
    departureElevationFt: elevation.optional().describe("Default: aviationweather.gov"),
    destinationElevationFt: elevation.optional().describe("Default: aviationweather.gov"),
    alternateElevationFt: elevation.optional().describe("Default: aviationweather.gov"),
  })
  .describe(
    "Overrides for the computed nav log: cruise power setting (TAS, fuel flow), step climbs (cruiseSegments), climb, descent, airport elevations; each field given replaces the default",
  );

/** calculate_weight_balance's input, its profile optional: the flight's aircraft type fills it in. */
const loading = z
  .object(calculateWeightBalanceInput.shape)
  .describe(
    "Weight and balance loading, as calculate_weight_balance takes it: stationLoads and fuelGal; aircraftModel or aircraft (default: the built-in profile of flight.aircraftType); empty weight and arm (default: the profile's typical empty weight)",
  );

export const generateFlightBriefingInput = z.object({
  flight: flightSchema,
  fuelPlan: fuelPlan.optional(),
  performance: performance.optional(),
  loading: loading.optional(),
  metarTaf: z
    .array(metarTafItem)
    .max(12)
    .optional()
    .describe(
      "get_metar_taf output, one per airport (departure, destination, alternates, Field 18 RALT/ en-route alternates); airports left out are fetched",
    ),
  notams: z
    .array(notamsItem)
    .max(12)
    .optional()
    .describe(
      "get_notams output, one per airport (departure, destination, alternates, Field 18 RALT/ en-route alternates); airports left out are fetched",
    ),
  navLog: navLog
    .optional()
    .describe("generate_nav_log output, embedded instead of the briefing's own nav log"),
  compliance: compliance
    .optional()
    .describe("check_flight_compliance output (fuel and compliance section)"),
  weightBalance: weightBalance
    .optional()
    .describe("calculate_weight_balance output, embedded instead of the W&B computed from loading"),
  weatherCharts: z
    .looseObject({ formattedHtml: formattedHtml("generate_weather_charts") })
    .optional()
    .describe(
      "generate_weather_charts output, embedded instead of the charts the briefing fetches",
    ),
  pet: briefingPet.optional(),
  oceanicTrack: briefingOceanicTrack.optional(),
  countriesCrossed: briefingCountriesCrossed.optional(),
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
export type FuelPlan = z.output<typeof fuelPlan>;
export type BriefingPerformance = z.output<typeof performance>;
export type BriefingLoading = z.output<typeof loading>;

export const GENERATE_FLIGHT_BRIEFING_EXAMPLE = {
  flight: EXAMPLE_FLIGHT,
  fuelPlan: { finalReserveMin: 45 },
  performance: { cruise: { powerSetting: "65 % / 2400 rpm", tasKt: 110, fuelFlowPph: 51 } },
  loading: {
    emptyWeightLbs: 1680,
    emptyArmIn: 39.6,
    stationLoads: [{ station: "frontSeats", weightLbs: 340, label: "Pilot and passenger" }],
    fuelGal: 40,
    taxiFuelGal: 1.4,
  },
  crewNotes: "Training flight: two circuits at Haifa before the full-stop landing.",
} satisfies z.input<typeof generateFlightBriefingInput>;
