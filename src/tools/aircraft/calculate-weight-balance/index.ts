// calculate_weight_balance: weights and CG for one loading, checked against the aircraft's limits.

import { defineTool } from "../../define-tool";
import { envelopeChartSvg } from "./chart";
import { weightBalanceHtml } from "./html";
import { calculateWeightBalance, profileFor } from "./logic";
import { calculateWeightBalanceInput } from "./schema";

export const calculateWeightBalanceTool = defineTool({
  name: "calculate_weight_balance",
  description:
    "Weight and balance for one loading: ramp, takeoff, landing and zero-fuel weights and CG, checked against " +
    "the CG envelope, maximum weights, station and baggage limits and usable fuel. " +
    "Inputs: aircraftModel (built-in: C152, C152-LR (long-range tanks), C172S, C182T or PA-28-181 from the " +
    "handbook or type-certificate data; DA40, DA42, PA44, SR22, C208, BE58, PC12, C525, C560, C650, C750, CL35, " +
    "GL5T, GLEX, G550, G650, E55P, B738, A320, A321, B77W, E190 with typical values, flagged as unverified; " +
    "B744 and B748 with Boeing's published weights only: no CG envelope, so only weights are checked) or " +
    "aircraft (your own profile: stations with arms, envelope, limits), optional profileOverrides (stations " +
    "changed by id or added: armIn, armRangeIn, maxWeightLbs; maximum weights, fuel arm and capacity, " +
    "envelope, combined limits; the rest of the profile kept), emptyWeightLbs and emptyArmIn from the " +
    "aircraft's W&B record (default: the profile's typical empty weight, flagged in notes), " +
    "stationLoads (station id, weightLbs, optional armIn), fuelGal, optional taxiFuelGal and tripFuelGal. " +
    "Returns aircraft (isVerified, overrides), isWithinLimits, isCgChecked (false when the profile lacks an envelope or an arm: weights only, with a note), notes (typical values and overrides used), checks, conditions (weight, cgIn and limits at takeoff / landing / zero fuel), loads, " +
    "stations, envelopeChartSvg and formattedHtml. Normal category only. " +
    "Pairs well with: calculate_fuel_profile, get_aircraft_performance.",
  input: calculateWeightBalanceInput,
  example: {
    aircraftModel: "C172S",
    emptyWeightLbs: 1680,
    emptyArmIn: 39.6,
    stationLoads: [
      { station: "frontSeats", weightLbs: 340, label: "Pilot and passenger" },
      { station: "rearSeats", weightLbs: 150 },
      { station: "baggageA", weightLbs: 30 },
    ],
    fuelGal: 40,
    taxiFuelGal: 1.4,
    tripFuelGal: 20,
  },
  run: (input) => {
    const result = calculateWeightBalance(input);
    const envelopeChart = envelopeChartSvg(profileFor(input), result.conditions);
    return {
      ...result,
      envelopeChartSvg: envelopeChart,
      formattedHtml: weightBalanceHtml(result, envelopeChart),
    };
  },
});

export {
  aircraftProfile,
  calculateWeightBalanceInput,
  type AircraftProfile,
  type CalculateWeightBalanceInput,
} from "./schema";
export { BUILT_IN_MODELS, BUILT_IN_PROFILES, type BuiltInModel } from "./profiles";
export type { LoadingCondition, WeightBalanceResult } from "./logic";
export type { Check, LoadRow } from "./loads";
