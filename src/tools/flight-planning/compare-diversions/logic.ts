import { distanceNm, initialBearingDeg, round } from "../../../utils/geodesy";
import type { CompareDiversionsInput, DiversionCandidate } from "./schema";
import {
  WEIGHTS,
  facilitiesScore,
  fuelScore,
  minimumsFor,
  runwayScore,
  weatherScore,
  type ScoreBreakdown,
} from "./scoring";

export interface DiversionOption {
  icao: string;
  name?: string;
  distanceNm: number;
  bearingDeg: number;
  eteMin: number;
  fuelRequiredLbs: number;
  fuelOnArrivalLbs: number;
  longestRunwayFt: number;
  hasIls: boolean;
  hasAtc: boolean;
  isReachable: boolean;
  isRunwaySuitable: boolean;
  isWeatherSuitable: boolean;
  /** Reachable, runway and weather suitable, and meets requireIls / requireAtc. */
  isSuitable: boolean;
  score: number;
  scoreBreakdown: ScoreBreakdown;
  warnings: string[];
}

export interface DiversionResult {
  recommended?: { icao: string; name?: string; score: number; reasoning: string };
  options: DiversionOption[];
  enduranceMin: number;
  maxRangeNm: number;
  hasSuitableOption: boolean;
  isEmergencyAdvised: boolean;
  explanation: string;
}

function weatherWarnings(airport: DiversionCandidate): string[] {
  const minimums = minimumsFor(airport);
  const { ceilingFt, visibilitySm, flightCategory } = airport.weather ?? {};
  const warnings: string[] = [];
  if (ceilingFt !== undefined && ceilingFt < minimums.ceilingFt)
    warnings.push(
      `Ceiling ${String(ceilingFt)} ft below about ${String(minimums.ceilingFt)} ft minimums`,
    );
  if (visibilitySm !== undefined && visibilitySm < minimums.visibilitySm)
    warnings.push(
      `Visibility ${String(visibilitySm)} SM below about ${String(minimums.visibilitySm)} SM minimums`,
    );
  if (
    ceilingFt === undefined &&
    visibilitySm === undefined &&
    flightCategory === "LIFR" &&
    !airport.hasIls
  )
    warnings.push("LIFR without an ILS");
  return warnings;
}

function requirementWarnings(input: CompareDiversionsInput, airport: DiversionCandidate): string[] {
  const warnings: string[] = [];
  if (input.requireIls && !airport.hasIls) warnings.push("No ILS (required)");
  if (input.requireAtc && !airport.hasAtc) warnings.push("No tower (required)");
  return warnings;
}

function scoreOf(
  input: CompareDiversionsInput,
  airport: DiversionCandidate,
  fit: { distanceNm: number; maxRangeNm: number; spareMin: number },
) {
  const fractions: ScoreBreakdown = {
    distance: fit.maxRangeNm > 0 ? Math.max(0, 1 - fit.distanceNm / fit.maxRangeNm) : 0,
    weather: weatherScore(airport.weather),
    runway: runwayScore(airport.longestRunwayFt, input.minRunwayLengthFt),
    fuel: fit.spareMin >= 0 ? fuelScore(fit.spareMin) : 0,
    facilities: facilitiesScore(airport),
  };
  const weights = WEIGHTS[input.urgency];
  const parts = Object.keys(fractions) as (keyof ScoreBreakdown)[];
  const breakdown = Object.fromEntries(
    parts.map((part) => [part, round(fractions[part] * weights[part], 1)]),
  ) as ScoreBreakdown;
  const total = parts.reduce((sum, part) => sum + breakdown[part], 0);
  return { breakdown, total };
}

function evaluate(
  input: CompareDiversionsInput,
  airport: DiversionCandidate,
  maxRangeNm: number,
): DiversionOption {
  const distance = distanceNm(input, airport);
  const hours = distance / input.groundSpeedKt;
  const fuelOnArrival = input.fuelRemainingLbs - hours * input.fuelFlowPph;
  const spareMin = ((fuelOnArrival - input.reserveFuelLbs) / input.fuelFlowPph) * 60;
  const isReachable = spareMin >= 0;
  const isRunwaySuitable = airport.longestRunwayFt >= input.minRunwayLengthFt;
  const weatherIssues = weatherWarnings(airport);
  const unmet = requirementWarnings(input, airport);
  const { breakdown, total } = scoreOf(input, airport, {
    distanceNm: distance,
    maxRangeNm,
    spareMin,
  });
  return {
    icao: airport.icao,
    name: airport.name,
    distanceNm: round(distance, 1),
    bearingDeg: round(initialBearingDeg(input, airport)),
    eteMin: round(hours * 60),
    fuelRequiredLbs: round(hours * input.fuelFlowPph),
    fuelOnArrivalLbs: round(fuelOnArrival),
    longestRunwayFt: airport.longestRunwayFt,
    hasIls: airport.hasIls,
    hasAtc: airport.hasAtc,
    isReachable,
    isRunwaySuitable,
    isWeatherSuitable: weatherIssues.length === 0,
    isSuitable: isReachable && isRunwaySuitable && weatherIssues.length === 0 && unmet.length === 0,
    score: isReachable ? round(total) : 0,
    scoreBreakdown: breakdown,
    warnings: [
      ...(isReachable ? [] : ["Not enough fuel to arrive with the reserve"]),
      ...(isRunwaySuitable
        ? []
        : [
            `Runway ${String(airport.longestRunwayFt)} ft, below ${String(input.minRunwayLengthFt)} ft`,
          ]),
      ...weatherIssues,
      ...unmet,
    ],
  };
}

function reasoningFor(best: DiversionOption, weights: ScoreBreakdown): string {
  const reasons = [
    ...(best.distanceNm <= 20 ? ["close"] : []),
    ...(best.scoreBreakdown.weather >= 0.8 * weights.weather ? ["good weather"] : []),
    ...(best.hasIls ? ["ILS"] : []),
    ...(best.hasAtc ? ["tower"] : []),
  ];
  return reasons.length > 0 ? `best score: ${reasons.join(", ")}` : "best score";
}

/** Scores candidates (distance, weather, runway, fuel, facilities) and ranks suitable airports first. */
export function compareDiversions(input: CompareDiversionsInput): DiversionResult {
  const usableHours = Math.max(
    0,
    (input.fuelRemainingLbs - input.reserveFuelLbs) / input.fuelFlowPph,
  );
  const maxRangeNm = usableHours * input.groundSpeedKt;
  const options = input.candidates
    .map((airport) => evaluate(input, airport, maxRangeNm))
    .sort(
      (first, second) =>
        Number(second.isSuitable) - Number(first.isSuitable) || second.score - first.score,
    );
  const suitable = options.filter((option) => option.isSuitable);
  const best = suitable[0];
  const enduranceMin = (input.fuelRemainingLbs / input.fuelFlowPph) * 60;
  return {
    recommended: best && {
      icao: best.icao,
      name: best.name,
      score: best.score,
      reasoning: reasoningFor(best, WEIGHTS[input.urgency]),
    },
    options,
    enduranceMin: round(enduranceMin),
    maxRangeNm: round(maxRangeNm),
    hasSuitableOption: best !== undefined,
    isEmergencyAdvised:
      !best || input.urgency === "emergency" || (usableHours * 60 < 30 && suitable.length <= 1),
    explanation: best
      ? `${String(suitable.length)} of ${String(options.length)} airports are suitable within ${String(round(maxRangeNm))} NM. Best: ${best.icao} (score ${String(best.score)}).`
      : `No suitable airport within ${String(round(maxRangeNm))} NM: consider declaring an emergency.`,
  };
}
