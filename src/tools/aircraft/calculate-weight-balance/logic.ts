import { round } from "../../../utils/geodesy";
import { cgLimitsAt } from "./envelope";
import { loadRows, row, stationChecks, type Check, type LoadRow } from "./loads";
import { applyOverrides, overriddenFields } from "./overrides";
import { BUILT_IN_PROFILES, isVerifiedModel } from "./profiles";
import type { AircraftProfile, CalculateWeightBalanceInput } from "./schema";

/** CG figures are null when the CG is not checked (no envelope or an unknown arm). */
export interface LoadingCondition {
  condition: "takeoff" | "landing" | "zero_fuel";
  weightLbs: number;
  cgIn: number | null;
  forwardLimitIn: number | null;
  aftLimitIn: number | null;
  isWithinEnvelope: boolean | null;
}

export interface WeightBalanceResult {
  /** isVerified: the profile's figures come from a cited handbook or data sheet (null: your own profile). */
  /** isVerified describes the built-in profile; overrides lists the fields profileOverrides changed. */
  aircraft: {
    name: string;
    model?: string;
    source?: string;
    isVerified: boolean | null;
    overrides: string[];
  };
  /** What the result rests on that is not the aircraft's own data (typical profile or empty weight). */
  notes: string[];
  loads: LoadRow[];
  payloadWeightLbs: number;
  fuelWeightLbs: number;
  rampWeightLbs: number;
  takeoffWeightLbs: number;
  takeoffCgIn: number | null;
  landingWeightLbs: number | null;
  landingCgIn: number | null;
  conditions: LoadingCondition[];
  totalMomentLbIn: number | null;
  /** False when the profile has no CG envelope or an arm is unknown: only weights were checked. */
  isCgChecked: boolean;
  isWithinLimits: boolean;
  checks: Check[];
  warnings: string[];
  stations: { id: string; name: string; armIn?: number; maxWeightLbs?: number }[];
  /** The profile's weight and fuel limits the checks used. */
  limits: {
    maxRampWeightLbs?: number;
    maxTakeoffWeightLbs: number;
    maxLandingWeightLbs?: number;
    maxZeroFuelWeightLbs?: number;
    usableFuelGal: number;
  };
}

export function profileFor(input: CalculateWeightBalanceInput): AircraftProfile {
  const base =
    input.aircraft ?? (input.aircraftModel ? BUILT_IN_PROFILES[input.aircraftModel] : undefined);
  if (!base) throw new Error("Give aircraftModel or aircraft.");
  return applyOverrides(base, input.profileOverrides);
}

const sum = (rows: readonly LoadRow[]) => rows.reduce((total, item) => total + item.weightLbs, 0);

/** Σ moment, or null when an arm is unknown. */
function momentOf(rows: readonly LoadRow[]): number | null {
  let total = 0;
  for (const item of rows) {
    if (item.momentLbIn === null) return null;
    total += item.momentLbIn;
  }
  return total;
}

/** CG = Σ moment / Σ weight (FAA-H-8083-1B ch. 2), checked against the envelope at that weight. */
function conditionOf(
  profile: AircraftProfile,
  condition: LoadingCondition["condition"],
  rows: readonly LoadRow[],
): LoadingCondition {
  const weightLbs = sum(rows);
  const moment = momentOf(rows);
  if (moment === null || !profile.cgEnvelope)
    return {
      condition,
      weightLbs: round(weightLbs, 1),
      cgIn: null,
      forwardLimitIn: null,
      aftLimitIn: null,
      isWithinEnvelope: null,
    };
  const cgIn = moment / weightLbs;
  const limits = cgLimitsAt(profile.cgEnvelope, weightLbs);
  return {
    condition,
    weightLbs: round(weightLbs, 1),
    cgIn: round(cgIn, 2),
    forwardLimitIn: round(limits.forwardLimitIn, 2),
    aftLimitIn: round(limits.aftLimitIn, 2),
    isWithinEnvelope:
      !limits.isAboveEnvelope && cgIn >= limits.forwardLimitIn && cgIn <= limits.aftLimitIn,
  };
}

function envelopeCheck(item: LoadingCondition): Check[] {
  if (item.cgIn === null || item.forwardLimitIn === null || item.aftLimitIn === null) return [];
  const name = `CG at ${item.condition.replace("_", " ")}`;
  const where = `${String(item.cgIn)} in at ${String(item.weightLbs)} lbs`;
  const limits = `${String(item.forwardLimitIn)}-${String(item.aftLimitIn)} in`;
  return [
    {
      name,
      status: item.isWithinEnvelope ? "pass" : "fail",
      details: item.isWithinEnvelope
        ? `${name}: ${where}, inside ${limits}`
        : `${name}: ${where} is outside the envelope (${limits} at that weight, or above its heaviest point)`,
    },
  ];
}

function maximumCheck(name: string, weightLbs: number, maxLbs: number | undefined): Check[] {
  if (maxLbs === undefined) return [];
  const isOver = weightLbs > maxLbs + 1e-9;
  return [
    {
      name,
      status: isOver ? "fail" : "pass",
      details: `${name}: ${String(round(weightLbs, 1))} lbs ${isOver ? ">" : "≤"} ${String(maxLbs)} lbs`,
    },
  ];
}

function fuelCheck(profile: AircraftProfile, input: CalculateWeightBalanceInput): Check {
  const loadedGal = input.fuelGal + input.taxiFuelGal;
  const isOver = loadedGal > profile.usableFuelGal + 1e-9;
  return {
    name: "Usable fuel",
    status: isOver ? "fail" : "pass",
    details: `Fuel loaded ${String(loadedGal)} gal ${isOver ? ">" : "≤"} ${String(profile.usableFuelGal)} gal usable`,
  };
}

/** The weighed rows and the loading conditions they give. */
interface Loading {
  profile: AircraftProfile;
  payload: LoadRow[];
  zeroFuel: LoadRow[];
  fuel: LoadRow;
  takeoffRows: LoadRow[];
  takeoff: LoadingCondition;
  landing: LoadingCondition | undefined;
  conditions: LoadingCondition[];
  rampWeightLbs: number;
}

/** Empty weight and CG: the aircraft's own when given, else the profile's typical values. */
function emptyRow(input: CalculateWeightBalanceInput, profile: AircraftProfile): LoadRow {
  if (input.emptyWeightLbs !== undefined) {
    if (profile.cgEnvelope && input.emptyArmIn === undefined)
      throw new Error(
        "emptyWeightLbs needs emptyArmIn (from the aircraft's W&B record): this profile has a CG envelope to check.",
      );
    return row("Basic empty weight", input.emptyWeightLbs, input.emptyArmIn);
  }
  const typical = profile.typicalEmpty;
  if (!typical)
    throw new Error("Give emptyWeightLbs and emptyArmIn from the aircraft's W&B record.");
  return row("Basic empty weight (typical)", typical.weightLbs, typical.armIn);
}

/** Why the CG was not checked, or null when it was. */
function cgNote(profile: AircraftProfile, takeoff: LoadingCondition): string | null {
  if (takeoff.cgIn !== null) return null;
  const missing = profile.cgEnvelope
    ? "an arm is unknown (emptyArmIn, or a station's or the fuel's armIn)"
    : "the profile has no CG envelope or station arms";
  return `CG not checked, weights only: ${missing}. Give them from the aircraft's load sheet or AFM (profileOverrides: cgEnvelope, fuelArmIn, stations[].armIn; emptyArmIn).`;
}

function notesOf(input: CalculateWeightBalanceInput, profile: AircraftProfile): string[] {
  const notes: string[] = [];
  if (input.aircraftModel && !isVerifiedModel(input.aircraftModel))
    notes.push(
      `The ${profile.name} profile carries typical values, not verified against its AFM/POH: check the limits and arms before relying on it.`,
    );
  const changed = overriddenFields(input.profileOverrides);
  if (changed.length > 0) notes.push(`Profile changed by profileOverrides: ${changed.join(", ")}.`);
  const typical = profile.typicalEmpty;
  if (input.emptyWeightLbs === undefined && typical)
    notes.push(
      `Empty weight ${String(typical.weightLbs)} lbs${typical.armIn === undefined ? "" : ` at ${String(typical.armIn)} in`} is a typical value: use the aircraft's own W&B record (emptyWeightLbs, emptyArmIn).`,
    );
  return notes;
}

function loadingOf(input: CalculateWeightBalanceInput): Loading {
  const profile = profileFor(input);
  const density = profile.fuelDensityLbsPerGal;
  const payload = loadRows(profile, input.stationLoads);
  const zeroFuel = [emptyRow(input, profile), ...payload];
  const fuel = row(
    `Fuel (${String(input.fuelGal)} gal)`,
    input.fuelGal * density,
    profile.fuelArmIn,
  );
  const takeoffRows = [...zeroFuel, fuel];
  const takeoff = conditionOf(profile, "takeoff", takeoffRows);
  const landing = landingCondition(profile, input, takeoffRows);
  const conditions = [
    takeoff,
    ...(landing ? [landing] : []),
    conditionOf(profile, "zero_fuel", zeroFuel),
  ];
  const rampWeightLbs = takeoff.weightLbs + input.taxiFuelGal * density;
  return {
    profile,
    payload,
    zeroFuel,
    fuel,
    takeoffRows,
    takeoff,
    landing,
    conditions,
    rampWeightLbs,
  };
}

function checksOf(input: CalculateWeightBalanceInput, loading: Loading): Check[] {
  const { profile, landing } = loading;
  return [
    ...stationChecks(profile, loading.payload),
    fuelCheck(profile, input),
    ...maximumCheck("Ramp weight", loading.rampWeightLbs, profile.maxRampWeightLbs),
    ...maximumCheck("Takeoff weight", loading.takeoff.weightLbs, profile.maxTakeoffWeightLbs),
    ...(landing
      ? maximumCheck("Landing weight", landing.weightLbs, profile.maxLandingWeightLbs)
      : []),
    ...maximumCheck("Zero-fuel weight", sum(loading.zeroFuel), profile.maxZeroFuelWeightLbs),
    ...loading.conditions.flatMap(envelopeCheck),
  ];
}

const limitsOf = (profile: AircraftProfile): WeightBalanceResult["limits"] => ({
  maxRampWeightLbs: profile.maxRampWeightLbs,
  maxTakeoffWeightLbs: profile.maxTakeoffWeightLbs,
  maxLandingWeightLbs: profile.maxLandingWeightLbs,
  maxZeroFuelWeightLbs: profile.maxZeroFuelWeightLbs,
  usableFuelGal: profile.usableFuelGal,
});

const roundedRow = (item: LoadRow): LoadRow => ({
  ...item,
  weightLbs: round(item.weightLbs, 1),
  momentLbIn: item.momentLbIn === null ? null : round(item.momentLbIn),
});

/** Weights, CG at takeoff, landing and zero fuel, and every limit check, for one loading. */
export function calculateWeightBalance(input: CalculateWeightBalanceInput): WeightBalanceResult {
  const loading = loadingOf(input);
  const { profile, takeoff, landing } = loading;
  const checks = checksOf(input, loading);
  const moment = momentOf(loading.takeoffRows);
  const cgNotChecked = cgNote(profile, takeoff);
  return {
    aircraft: {
      name: profile.name,
      model: input.aircraftModel,
      source: profile.source,
      isVerified: input.aircraftModel ? isVerifiedModel(input.aircraftModel) : null,
      overrides: overriddenFields(input.profileOverrides),
    },
    notes: [...notesOf(input, profile), ...(cgNotChecked ? [cgNotChecked] : [])],
    loads: loading.takeoffRows.map(roundedRow),
    payloadWeightLbs: round(sum(loading.payload), 1),
    fuelWeightLbs: round(loading.fuel.weightLbs, 1),
    rampWeightLbs: round(loading.rampWeightLbs, 1),
    takeoffWeightLbs: takeoff.weightLbs,
    takeoffCgIn: takeoff.cgIn,
    landingWeightLbs: landing?.weightLbs ?? null,
    landingCgIn: landing?.cgIn ?? null,
    conditions: loading.conditions,
    totalMomentLbIn: moment === null ? null : round(moment),
    isCgChecked: cgNotChecked === null,
    isWithinLimits: checks.every((check) => check.status === "pass"),
    checks,
    warnings: checks.filter((check) => check.status === "fail").map((check) => check.details),
    stations: profile.stations.map(({ id, name, armIn, maxWeightLbs }) => ({
      id,
      name,
      armIn,
      maxWeightLbs,
    })),
    limits: limitsOf(profile),
  };
}

function landingCondition(
  profile: AircraftProfile,
  input: CalculateWeightBalanceInput,
  takeoffRows: readonly LoadRow[],
): LoadingCondition | undefined {
  if (input.tripFuelGal === undefined) return undefined;
  const burn = row(
    "Trip fuel",
    -input.tripFuelGal * profile.fuelDensityLbsPerGal,
    profile.fuelArmIn,
  );
  return conditionOf(profile, "landing", [...takeoffRows, burn]);
}
