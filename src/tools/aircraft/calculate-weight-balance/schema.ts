import { z } from "zod";

import { BUILT_IN_MODELS, BUILT_IN_PROFILES } from "./profiles";

const pounds = (description: string) => z.number().min(0).max(1_500_000).describe(description);
const arm = (description: string) => z.number().min(-2000).max(5000).describe(description);
const gallons = (description: string) => z.number().min(0).max(100_000).describe(description);

/**
 * A forward-to-aft arm range. Written as an array of two numbers, not a tuple: zod emits a tuple as the
 * draft-07 array form `items: [a, b]`, which the Claude API refuses (and drops the tool).
 */
const armRange = (description: string) =>
  z
    .array(arm("Arm, inches aft of datum"))
    .length(2)
    .transform(([forwardIn = 0, aftIn = 0]): [number, number] => [forwardIn, aftIn])
    .optional()
    .describe(`${description}: [forward end, aft end]`);

const stationId = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9]*$/)
  .max(40)
  .describe("Station id, camelCase, e.g. rearSeats");

export const station = z
  .object({
    id: stationId,
    name: z.string().min(1).max(60).describe("Station name, e.g. Rear seats"),
    armIn: arm(
      "Arm, inches aft of datum (unknown only in a profile without cgEnvelope)",
    ).optional(),
    armRangeIn: armRange(
      "Arms a load may use here (adjustable seat, baggage area), inches aft of datum",
    ),
    maxWeightLbs: pounds("Maximum load at this station, pounds").optional(),
  })
  .refine((value) => !value.armRangeIn || value.armRangeIn[0] <= value.armRangeIn[1], {
    error: "armRangeIn must run forward to aft",
    path: ["armRangeIn"],
  });

export type Station = z.infer<typeof station>;

export const envelopePoint = z
  .object({
    weightLbs: pounds("Gross weight, pounds"),
    forwardLimitIn: arm("Forward CG limit at this weight, inches aft of datum"),
    aftLimitIn: arm("Aft CG limit at this weight, inches aft of datum"),
  })
  .refine((point) => point.forwardLimitIn <= point.aftLimitIn, {
    error: "forwardLimitIn must not be aft of aftLimitIn",
    path: ["forwardLimitIn"],
  });

export type EnvelopePoint = z.infer<typeof envelopePoint>;

export const combinedLimit = z.object({
  stationIds: z.array(stationId).min(2).max(10).describe("Stations whose loads add up"),
  maxWeightLbs: pounds("Maximum combined load, pounds"),
});

export const aircraftProfile = z
  .object({
    name: z.string().min(1).max(80).describe("Aircraft name, e.g. Cessna 172S"),
    maxRampWeightLbs: pounds("Maximum ramp (taxi) weight, pounds").optional(),
    maxTakeoffWeightLbs: pounds("Maximum takeoff weight, pounds"),
    maxLandingWeightLbs: pounds("Maximum landing weight, pounds").optional(),
    maxZeroFuelWeightLbs: pounds("Maximum zero-fuel weight, pounds").optional(),
    stations: z.array(station).min(1).max(30).describe("Loading stations"),
    combinedLimits: z
      .array(combinedLimit)
      .max(10)
      .default([])
      .describe("Limits on the sum of several stations, e.g. baggage areas"),
    fuelArmIn: arm(
      "Fuel arm, inches aft of datum (unknown only in a profile without cgEnvelope)",
    ).optional(),
    usableFuelGal: gallons("Usable fuel capacity, US gallons"),
    fuelDensityLbsPerGal: z
      .number()
      .positive()
      .max(10)
      .default(6)
      .describe("Fuel weight per US gallon, pounds (6.0 avgas, 6.7 jet fuel)"),
    cgEnvelope: z
      .array(envelopePoint)
      .min(2)
      .max(50)
      .optional()
      .describe(
        "CG limits by weight, linear between points; the lightest point's limits apply below it. Without it (and the arms) only weights are checked",
      ),
    typicalEmpty: z
      .object({
        weightLbs: pounds("Typical empty weight, pounds"),
        armIn: arm("Typical empty-weight CG, inches aft of datum").optional(),
      })
      .optional()
      .describe("Typical empty weight and CG, used when the loading gives none"),
    source: z.string().max(500).optional().describe("Where these figures come from"),
  })
  .refine(
    (profile) =>
      !profile.cgEnvelope ||
      (profile.fuelArmIn !== undefined &&
        profile.stations.every((item) => item.armIn !== undefined)),
    {
      error: "a profile with cgEnvelope needs fuelArmIn and every station's armIn",
      path: ["cgEnvelope"],
    },
  );

export type AircraftProfile = z.output<typeof aircraftProfile>;

/** One station changed by id, or added (with name and armIn). */
export const stationOverride = z
  .object({
    id: stationId,
    name: z.string().min(1).max(60).optional().describe("Station name (needed for a new station)"),
    armIn: arm("Arm, inches aft of datum (needed for a new station)").optional(),
    armRangeIn: armRange("Arms a load may use here, inches aft of datum"),
    maxWeightLbs: pounds("Maximum load at this station, pounds").optional(),
  })
  .refine((value) => !value.armRangeIn || value.armRangeIn[0] <= value.armRangeIn[1], {
    error: "armRangeIn must run forward to aft",
    path: ["armRangeIn"],
  });

/** Changes laid over the profile in use; every field optional, the rest of the profile kept. */
export const profileOverrides = z.object({
  stations: z
    .array(stationOverride)
    .max(30)
    .optional()
    .describe("Stations changed by id (arm, arm range, maximum load) or added"),
  maxRampWeightLbs: pounds("Maximum ramp weight, pounds").optional(),
  maxTakeoffWeightLbs: pounds("Maximum takeoff weight, pounds").optional(),
  maxLandingWeightLbs: pounds("Maximum landing weight, pounds").optional(),
  maxZeroFuelWeightLbs: pounds("Maximum zero-fuel weight, pounds").optional(),
  fuelArmIn: arm("Fuel arm, inches aft of datum").optional(),
  usableFuelGal: gallons("Usable fuel capacity, US gallons").optional(),
  fuelDensityLbsPerGal: z
    .number()
    .positive()
    .max(10)
    .optional()
    .describe("Fuel weight per US gallon, pounds"),
  cgEnvelope: z
    .array(envelopePoint)
    .min(2)
    .max(50)
    .optional()
    .describe("CG envelope replacing the profile's"),
  combinedLimits: z
    .array(combinedLimit)
    .max(10)
    .optional()
    .describe("Combined limits replacing the profile's"),
});

export type ProfileOverrides = z.output<typeof profileOverrides>;

export const stationLoad = z.object({
  station: stationId.describe("Station id from the profile, e.g. frontSeats"),
  weightLbs: pounds("Load, pounds"),
  armIn: arm("Arm for this load, inches (within the station's armRangeIn)")
    .optional()
    .describe(
      "Arm for this load, inches; only for stations with armRangeIn (adjustable seat, baggage area)",
    ),
  label: z.string().max(60).optional().describe("What the load is, e.g. Pilot"),
});

export type StationLoad = z.infer<typeof stationLoad>;

export const calculateWeightBalanceInput = z
  .object({
    aircraftModel: z
      .enum(BUILT_IN_MODELS)
      .optional()
      .describe(
        "Built-in profile: C152, C152-LR, C172S, C182T, PA-28-181 from handbook / type-certificate data; the other ICAO types carry typical values. Give this or aircraft",
      ),
    aircraft: aircraftProfile
      .optional()
      .describe("Your own profile, from the POH and the aircraft's W&B record"),
    emptyWeightLbs: z
      .number()
      .positive()
      .max(1_500_000)
      .optional()
      .describe(
        "Basic empty weight from the aircraft's own W&B record, pounds. Default: the profile's typical empty weight",
      ),
    emptyArmIn: arm(
      "Empty-weight CG from the aircraft's own W&B record, inches aft of datum (with emptyWeightLbs; without it the CG is not checked)",
    ).optional(),
    profileOverrides: profileOverrides
      .optional()
      .describe(
        "Changes to the profile, e.g. arms and limits from the aircraft's own W&B report; the rest of the profile is kept",
      ),
    stationLoads: z.array(stationLoad).max(40).default([]).describe("People, baggage and cargo"),
    fuelGal: gallons("Usable fuel at takeoff, US gallons"),
    taxiFuelGal: gallons(
      "Fuel burned before takeoff, US gallons (adds to the ramp weight)",
    ).default(0),
    tripFuelGal: gallons("Fuel burned in flight, US gallons (gives the landing weight)").optional(),
  })
  .refine((input) => (input.aircraftModel === undefined) !== (input.aircraft === undefined), {
    error: "give exactly one of aircraftModel or aircraft",
    path: ["aircraftModel"],
  })
  .refine((input) => input.emptyArmIn === undefined || input.emptyWeightLbs !== undefined, {
    error: "emptyArmIn needs emptyWeightLbs",
    path: ["emptyWeightLbs"],
  })
  .refine(
    (input) =>
      input.emptyWeightLbs !== undefined ||
      (input.aircraft ?? (input.aircraftModel && BUILT_IN_PROFILES[input.aircraftModel]))
        ?.typicalEmpty !== undefined,
    {
      error: "give emptyWeightLbs (and emptyArmIn): this profile has no typical empty weight",
      path: ["emptyWeightLbs"],
    },
  )
  .refine((input) => input.tripFuelGal === undefined || input.tripFuelGal <= input.fuelGal, {
    error: "tripFuelGal cannot exceed fuelGal",
    path: ["tripFuelGal"],
  });

export type CalculateWeightBalanceInput = z.output<typeof calculateWeightBalanceInput>;
