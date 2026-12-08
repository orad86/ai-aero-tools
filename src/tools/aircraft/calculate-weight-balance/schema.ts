import { z } from "zod";

import { BUILT_IN_MODELS } from "./profiles";

const pounds = (description: string) => z.number().min(0).max(1_500_000).describe(description);
const arm = (description: string) => z.number().min(-2000).max(5000).describe(description);
const gallons = (description: string) => z.number().min(0).max(100_000).describe(description);

const stationId = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9]*$/)
  .max(40)
  .describe("Station id, camelCase, e.g. rearSeats");

export const station = z
  .object({
    id: stationId,
    name: z.string().min(1).max(60).describe("Station name, e.g. Rear seats"),
    armIn: arm("Arm, inches aft of datum"),
    armRangeIn: z
      .tuple([arm("Forward end, inches"), arm("Aft end, inches")])
      .optional()
      .describe("Arms a load may use here (adjustable seat, baggage area), inches aft of datum"),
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

export const aircraftProfile = z.object({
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
  fuelArmIn: arm("Fuel arm, inches aft of datum"),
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
    .describe(
      "CG limits by weight, linear between points; the lightest point's limits apply below it",
    ),
  source: z.string().max(500).optional().describe("Where these figures come from"),
});

export type AircraftProfile = z.output<typeof aircraftProfile>;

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
      .describe("Built-in profile (handbook / type-certificate data); give this or aircraft"),
    aircraft: aircraftProfile
      .optional()
      .describe("Your own profile, from the POH and the aircraft's W&B record"),
    emptyWeightLbs: z
      .number()
      .positive()
      .max(1_500_000)
      .describe("Basic empty weight from the aircraft's own W&B record, pounds"),
    emptyArmIn: arm("Empty-weight CG from the aircraft's own W&B record, inches aft of datum"),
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
  .refine((input) => input.tripFuelGal === undefined || input.tripFuelGal <= input.fuelGal, {
    error: "tripFuelGal cannot exceed fuelGal",
    path: ["tripFuelGal"],
  });

export type CalculateWeightBalanceInput = z.output<typeof calculateWeightBalanceInput>;
