// Built-in aircraft profiles. The verified ones (C152, C152-LR, C172S, C182T, PA-28-181): weights, CG
// envelopes, fuel and baggage limits from the manufacturer's handbook or the EASA type-certificate data
// sheet cited in each `source`; station arms the data sheet does not give come from the document named
// there. Normal category (utility for the 152, its only category). Every other type carries the
// original ai-aero-tools typical values (src/data/aircraft-profiles.ts), labelled as unverified. The
// typical empty weight of every profile is a default only: the aircraft's own W&B record wins.

import { TYPICAL_PROFILES_SOURCE, TYPICAL_WB_PROFILES } from "../../../data/aircraft-profiles";
import type { AircraftProfile } from "./schema";

const VERIFIED_MODELS = ["C152", "C152-LR", "C172S", "C182T", "PA-28-181"] as const;

/** ICAO type designators that take a verified profile. */
const VERIFIED_ALIASES = {
  C172: "C172S",
  C182: "C182T",
  P28A: "PA-28-181",
  PA28: "PA-28-181",
} as const;

/** Types with typical (unverified) profiles only, by ICAO designator. */
const TYPICAL_MODELS = [
  "DA40",
  "DA42",
  "PA44",
  "SR22",
  "C208",
  "BE58",
  "PC12",
  "C525",
  "C560",
  "C650",
  "C750",
  "CL35",
  "GL5T",
  "GLEX",
  "G550",
  "G650",
  "E55P",
  "B738",
  "A320",
  "A321",
  "B77W",
  "B744",
  "B748",
  "E190",
] as const;

export const BUILT_IN_MODELS = [
  ...VERIFIED_MODELS,
  "C172",
  "C182",
  "P28A",
  "PA28",
  ...TYPICAL_MODELS,
] as const;
export type BuiltInModel = (typeof BUILT_IN_MODELS)[number];

/** True when the model's profile is verified against a cited document. */
export function isVerifiedModel(model: BuiltInModel): boolean {
  return (VERIFIED_MODELS as readonly string[]).includes(model) || model in VERIFIED_ALIASES;
}

/** The built-in model for an ICAO type designator or model name, or null. */
export function builtInModelFor(type: string): BuiltInModel | null {
  const upper = type.trim().toUpperCase();
  return (BUILT_IN_MODELS as readonly string[]).includes(upper) ? (upper as BuiltInModel) : null;
}

/** A typical profile from the original data; throws when the data lacks it (a build error). */
function typical(code: string): AircraftProfile {
  const profile = TYPICAL_WB_PROFILES[code];
  if (!profile) throw new Error(`No typical profile for ${code}.`);
  return { ...profile, source: profile.source ?? TYPICAL_PROFILES_SOURCE };
}

/** The typical empty weight of the original profile, for a verified profile without one. */
const typicalEmpty = (code: string) => typical(code).typicalEmpty;

const C152_SOURCE =
  "Cessna Model 152 Pilot's Operating Handbook (1985, Original Issue): weight limits and CG range " +
  "p. 2-6, fuel p. 2-7, loading arrangements p. 6-7 (seats 39 in, 33-41; area 1 64 in, 50-76; area 2 " +
  "84 in, 76-94), sample loading problem p. 6-10.";

const C152: AircraftProfile = {
  name: "Cessna 152 (standard tanks)",
  maxRampWeightLbs: 1675,
  maxTakeoffWeightLbs: 1670,
  maxLandingWeightLbs: 1670,
  stations: [
    { id: "frontSeats", name: "Pilot and passenger", armIn: 39, armRangeIn: [33, 41] },
    {
      id: "baggageA",
      name: "Baggage area 1 / child's seat",
      armIn: 64,
      armRangeIn: [50, 76],
      maxWeightLbs: 120,
    },
    {
      id: "baggageB",
      name: "Baggage area 2",
      armIn: 84,
      armRangeIn: [76, 94],
      maxWeightLbs: 40,
    },
  ],
  combinedLimits: [{ stationIds: ["baggageA", "baggageB"], maxWeightLbs: 120 }],
  fuelArmIn: 42,
  usableFuelGal: 24.5,
  fuelDensityLbsPerGal: 6,
  cgEnvelope: [
    { weightLbs: 1350, forwardLimitIn: 31, aftLimitIn: 36.5 },
    { weightLbs: 1670, forwardLimitIn: 32.65, aftLimitIn: 36.5 },
  ],
  source: `${C152_SOURCE} Standard tanks: 24.5 gal usable at 42.0 in.`,
};

const C152_LR: AircraftProfile = {
  ...C152,
  name: "Cessna 152 (long-range tanks)",
  fuelArmIn: 39.5,
  usableFuelGal: 37.5,
  source: `${C152_SOURCE} Long-range tanks: 37.5 gal usable at 39.5 in.`,
};

const C172S: AircraftProfile = {
  name: "Cessna 172S",
  maxRampWeightLbs: 2558,
  maxTakeoffWeightLbs: 2550,
  maxLandingWeightLbs: 2550,
  stations: [
    { id: "frontSeats", name: "Pilot and front passenger", armIn: 37, armRangeIn: [34, 46] },
    { id: "rearSeats", name: "Rear passengers", armIn: 73 },
    {
      id: "baggageA",
      name: "Baggage area 1",
      armIn: 95,
      armRangeIn: [82, 108],
      maxWeightLbs: 120,
    },
    {
      id: "baggageB",
      name: "Baggage area 2",
      armIn: 123,
      armRangeIn: [108, 142],
      maxWeightLbs: 50,
    },
  ],
  combinedLimits: [{ stationIds: ["baggageA", "baggageB"], maxWeightLbs: 120 }],
  fuelArmIn: 48,
  usableFuelGal: 53,
  fuelDensityLbsPerGal: 6,
  cgEnvelope: [
    { weightLbs: 1950, forwardLimitIn: 35, aftLimitIn: 47.3 },
    { weightLbs: 2550, forwardLimitIn: 41, aftLimitIn: 47.3 },
  ],
  source:
    "EASA TCDS IM.A.051 Issue 11 (17 Nov 2025), 172S: masses, CG range, fuel (53 gal usable at 48.0 in), " +
    "rear seats 73 in, seat and baggage arm ranges, baggage limits. Default arms inside those ranges " +
    "(front seats 37, baggage 95 / 123 in) follow the 172S POH loading arrangement and were not checked " +
    "against the POH itself: give armIn for your seat position.",
};

const C182T: AircraftProfile = {
  name: "Cessna 182T",
  maxRampWeightLbs: 3110,
  maxTakeoffWeightLbs: 3100,
  maxLandingWeightLbs: 2950,
  stations: [
    { id: "frontSeats", name: "Pilot and front passenger", armIn: 37, armRangeIn: [32, 50] },
    { id: "rearSeats", name: "Rear passengers", armIn: 74 },
    { id: "baggageA", name: "Baggage area A", armIn: 97, armRangeIn: [82, 109], maxWeightLbs: 120 },
    {
      id: "baggageB",
      name: "Baggage area B",
      armIn: 116,
      armRangeIn: [109, 124],
      maxWeightLbs: 80,
    },
    {
      id: "baggageC",
      name: "Baggage area C",
      armIn: 129,
      armRangeIn: [124, 134],
      maxWeightLbs: 80,
    },
  ],
  combinedLimits: [
    { stationIds: ["baggageB", "baggageC"], maxWeightLbs: 80 },
    { stationIds: ["baggageA", "baggageB", "baggageC"], maxWeightLbs: 200 },
  ],
  fuelArmIn: 46.5,
  usableFuelGal: 87,
  fuelDensityLbsPerGal: 6,
  cgEnvelope: [
    { weightLbs: 2250, forwardLimitIn: 33, aftLimitIn: 46 },
    { weightLbs: 2700, forwardLimitIn: 35.5, aftLimitIn: 46 },
    { weightLbs: 3100, forwardLimitIn: 40.9, aftLimitIn: 46 },
  ],
  source:
    "EASA TCDS IM.A.052 Issue 10 (30 Oct 2024), 182T: masses, CG range, fuel (87 gal usable at 46.5 in), " +
    "baggage limits (120 lb at 82-109 in; 80 lb at 109-134 in; 200 lb combined). Station arms and ranges: " +
    "Cessna 182T NAV III Pilot's Information Manual (182TPHAUS-02), Figure 6-5 Loading Arrangements (front " +
    "seats 37 in, 32-50; rear 74; baggage A 97, 82-109; B 116, 109-124; C 129, 124-134; fuel 46.5 in).",
};

const PA28_181: AircraftProfile = {
  name: "Piper PA-28-181 Archer II / III",
  maxRampWeightLbs: 2558,
  maxTakeoffWeightLbs: 2550,
  stations: [
    { id: "frontSeats", name: "Pilot and front passenger", armIn: 80.5 },
    { id: "rearSeats", name: "Rear passengers", armIn: 118.1 },
    { id: "baggage", name: "Baggage", armIn: 142.8, maxWeightLbs: 200 },
  ],
  combinedLimits: [],
  fuelArmIn: 95,
  usableFuelGal: 48,
  fuelDensityLbsPerGal: 6,
  cgEnvelope: [
    { weightLbs: 2050, forwardLimitIn: 82, aftLimitIn: 93 },
    { weightLbs: 2550, forwardLimitIn: 88.6, aftLimitIn: 93 },
  ],
  source:
    "EASA TCDS IM.A.234 Issue 8 (09 Apr 2026), PA-28-181: masses, CG range (gear extended), 48 gal usable, " +
    "baggage 200 lb at 142.8 in. Seat and fuel arms: Piper PA-28-181 Cherokee Archer II POH, report VB-790 " +
    "Rev. 4, sample loading problem (front 80.5, rear 118.1, fuel 95.0 in).",
};

const VERIFIED_PROFILES: Record<(typeof VERIFIED_MODELS)[number], AircraftProfile> = {
  C152: { ...C152, typicalEmpty: typicalEmpty("C152") },
  "C152-LR": { ...C152_LR, typicalEmpty: typicalEmpty("C152") },
  C172S: { ...C172S, typicalEmpty: typicalEmpty("C172") },
  C182T: { ...C182T, typicalEmpty: typicalEmpty("C182") },
  "PA-28-181": { ...PA28_181, typicalEmpty: typicalEmpty("PA28") },
};

export const BUILT_IN_PROFILES = {
  ...VERIFIED_PROFILES,
  ...Object.fromEntries(
    Object.entries(VERIFIED_ALIASES).map(([alias, model]) => [alias, VERIFIED_PROFILES[model]]),
  ),
  ...Object.fromEntries(TYPICAL_MODELS.map((model) => [model, typical(model)])),
} as Record<BuiltInModel, AircraftProfile>;
