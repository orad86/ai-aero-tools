// generate_nav_log input: the route as points, the aircraft's performance per phase (from its POH or
// AFM), winds by altitude and the fuel policy. Nothing is assumed: a phase or reserve left out is not
// planned, and the notes say so.

import { z } from "zod";

import { latitudeSchema, longitudeSchema } from "../shared/schema";

const tasKt = z.number().positive().max(700).describe("True airspeed, knots");
const rateFpm = (phase: string) =>
  z.number().positive().max(10_000).describe(`Average ${phase} rate, feet per minute`);
const fuelFlowPph = (phase: string) =>
  z.number().positive().max(50_000).describe(`${phase} fuel flow, pounds per hour`);
const elevationFt = (description: string) =>
  z.number().min(-1_500).max(15_000).describe(description);
const cruiseAltitudeFt = z
  .number()
  .min(500)
  .max(60_000)
  .describe("Cruise altitude, feet (flight level × 100, e.g. 35000 for FL350)");

export const navLogPoint = z.object({
  identifier: z
    .string()
    .trim()
    .min(1)
    .max(12)
    .transform((value) => value.toUpperCase())
    .describe("Name shown in the log, e.g. LLBG or BALMA"),
  latitude: latitudeSchema.describe("Latitude, decimal degrees"),
  longitude: longitudeSchema.describe("Longitude, decimal degrees"),
  via: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{2,7}$/, "an airway designator, CVFR or DCT")
    .transform((value) => value.toUpperCase())
    .optional()
    .describe("How this point is reached from the previous one: airway, CVFR or DCT (default DCT)"),
});

const routePoints = z
  .array(navLogPoint)
  .min(2)
  .max(300)
  .describe(
    "Every point of the route in order, departure first and destination last (e.g. find_enroute_route's waypoints)",
  );

const phasePerformance = (phase: string) =>
  z.object({
    tasKt,
    rateFpm: rateFpm(phase),
    fuelFlowPph: fuelFlowPph(phase).optional(),
  });

/** Feet per nautical mile. */
const FEET_PER_NM = 6076.12;

/** Descent: a rate, or a path angle turned into a rate at the descent TAS (3° ≈ 5.3 fpm per knot). */
const descentPerformance = z
  .object({
    tasKt,
    rateFpm: rateFpm("descent").optional(),
    angleDeg: z
      .number()
      .min(1)
      .max(10)
      .optional()
      .describe("Descent path angle, degrees, instead of rateFpm (e.g. 3)"),
    fuelFlowPph: fuelFlowPph("descent").optional(),
  })
  .refine((phase) => (phase.rateFpm === undefined) !== (phase.angleDeg === undefined), {
    error: "give exactly one of rateFpm or angleDeg",
    path: ["rateFpm"],
  })
  .transform(({ angleDeg, rateFpm: rate, ...phase }) => ({
    ...phase,
    rateFpm:
      rate ??
      Math.round(phase.tasKt * Math.tan(((angleDeg ?? 3) * Math.PI) / 180) * (FEET_PER_NM / 60)),
  }));

export const windLevel = z
  .object({
    altitudeFt: z.number().min(0).max(60_000).describe("Altitude of this forecast level, feet"),
    directionDeg: z
      .number()
      .min(0)
      .max(360)
      .describe("Direction the wind blows from, degrees true"),
    speedKt: z.number().min(0).max(300).describe("Wind speed, knots"),
    temperatureC: z
      .number()
      .min(-90)
      .max(60)
      .optional()
      .describe("Outside air temperature, °C (gives OAT and ISA deviation)"),
    latitude: latitudeSchema
      .optional()
      .describe("Forecast position, decimal degrees (with longitude); omit for the whole route"),
    longitude: longitudeSchema.optional().describe("Forecast position, decimal degrees"),
  })
  .refine((level) => (level.latitude === undefined) === (level.longitude === undefined), {
    error: "give latitude and longitude together",
    path: ["longitude"],
  });

export type WindLevel = z.output<typeof windLevel>;

const alternate = z
  .object({
    routePoints: z
      .array(navLogPoint)
      .min(1)
      .max(100)
      .describe("Points after the destination, ending at the alternate airport"),
    cruiseAltitudeFt,
    elevationFt: elevationFt("Alternate elevation, feet MSL (needed with descent)").optional(),
  })
  .describe("Destination to alternate, planned like the main route and starting where it ends");

const reserves = z
  .object({
    contingencyPercent: z
      .number()
      .min(0)
      .max(20)
      .optional()
      .describe("Contingency fuel, percent of trip fuel (e.g. 5 under EASA CAT.OP.MPA.150)"),
    finalReserveMin: z
      .number()
      .min(0)
      .max(120)
      .optional()
      .describe(
        "Final reserve, minutes at cruise fuel flow (e.g. 30 day VFR / 45 IFR under 14 CFR 91.151 / 91.167)",
      ),
  })
  .describe("Fuel policy; each reserve left out is not added");

export const cruiseSegment = z.object({
  fromWaypoint: z
    .string()
    .trim()
    .min(1)
    .max(12)
    .transform((value) => value.toUpperCase())
    .describe("Route point where this segment starts (an identifier in routePoints), e.g. 50N030W"),
  altitudeFt: cruiseAltitudeFt
    .optional()
    .describe("Cruise altitude from here on, feet. Default: the previous one"),
  tasKt: tasKt.optional().describe("Cruise TAS from here on, knots. Default: the previous one"),
  fuelFlowPph: fuelFlowPph("Cruise")
    .optional()
    .describe(
      "Cruise fuel flow from here on, pounds per hour (lower as the aircraft gets lighter). Default: the previous one",
    ),
});

export type CruiseSegment = z.output<typeof cruiseSegment>;

const hasFuelFlow = (phase?: { fuelFlowPph?: number }) => phase?.fuelFlowPph !== undefined;

export const generateNavLogInput = z
  .object({
    routePoints,
    cruiseAltitudeFt,
    cruise: z.object({
      tasKt,
      fuelFlowPph: fuelFlowPph("Cruise").optional(),
      powerSetting: z
        .string()
        .trim()
        .min(1)
        .max(60)
        .optional()
        .describe(
          "Power setting these figures are for, e.g. 65 % / 2400 rpm or LRC (shown in the header)",
        ),
    }),
    cruiseSegments: z
      .array(cruiseSegment)
      .min(1)
      .max(10)
      .optional()
      .describe(
        "Step climbs and later cruise conditions, in route order: from fromWaypoint on, cruise at these figures. Each must start between top of climb and top of descent. The level change is taken as instant (its climb fuel is not planned); the descent starts from the last altitude. Omit: one cruise all the way",
      ),
    climb: phasePerformance("climb")
      .optional()
      .describe(
        "Climb from departureElevationFt, from the POH or AFM. Omit: the log starts at cruise",
      ),
    descent: descentPerformance
      .optional()
      .describe(
        "Descent to destinationElevationFt, at rateFpm or angleDeg. Omit: the log ends at cruise altitude",
      ),
    departureElevationFt: elevationFt(
      "Departure elevation, feet MSL (needed with climb)",
    ).optional(),
    destinationElevationFt: elevationFt(
      "Destination elevation, feet MSL (needed with descent)",
    ).optional(),
    winds: z
      .array(windLevel)
      .min(1)
      .max(400)
      .optional()
      .describe(
        "Winds aloft by altitude (e.g. from get_winds_aloft), for the whole route or per position: each leg uses the levels of the position nearest its midpoint. Omit: no wind",
      ),
    departureTimeUtc: z.iso
      .datetime({ offset: true })
      .optional()
      .describe("Departure time, ISO 8601 UTC, e.g. 2026-12-07T09:30:00Z (gives ETOs)"),
    fuelOnboardLbs: z
      .number()
      .positive()
      .max(1_000_000)
      .optional()
      .describe("Fuel at takeoff, lbs"),
    reserves: reserves.optional(),
    alternate: alternate.optional(),
    aircraftType: z.string().trim().max(40).optional().describe("Aircraft type, for the header"),
  })
  .refine((input) => !input.climb || input.departureElevationFt !== undefined, {
    error: "climb needs departureElevationFt",
    path: ["departureElevationFt"],
  })
  .refine(
    (input) =>
      !input.descent ||
      (input.destinationElevationFt !== undefined &&
        (!input.alternate || input.alternate.elevationFt !== undefined)),
    {
      error: "descent needs destinationElevationFt (and alternate.elevationFt with an alternate)",
      path: ["destinationElevationFt"],
    },
  )
  .refine(
    (input) => !input.climb || !input.alternate || input.destinationElevationFt !== undefined,
    { error: "climb to the alternate needs destinationElevationFt", path: ["alternate"] },
  )
  .refine(
    (input) =>
      [input.climb, input.descent]
        .filter((phase) => phase !== undefined)
        .every((phase) => hasFuelFlow(phase) === hasFuelFlow(input.cruise)),
    {
      error: "give fuelFlowPph for cruise and every phase given, or for none",
      path: ["cruise", "fuelFlowPph"],
    },
  )
  .refine((input) => hasFuelFlow(input.cruise) || !(input.cruiseSegments ?? []).some(hasFuelFlow), {
    error: "cruiseSegments fuelFlowPph needs cruise.fuelFlowPph",
    path: ["cruiseSegments"],
  })
  .refine(
    (input) => hasFuelFlow(input.cruise) || (input.fuelOnboardLbs === undefined && !input.reserves),
    { error: "fuelOnboardLbs and reserves need cruise.fuelFlowPph", path: ["cruise"] },
  );

export type GenerateNavLogInput = z.output<typeof generateNavLogInput>;
export type NavLogPoint = z.output<typeof navLogPoint>;
