import { round } from "../../../utils/geodesy";
import { windComponents } from "../shared/wind";
import type { CalculateOptimalAltitudeInput, CruiseLevel } from "./schema";

export interface LevelAnalysis {
  flightLevel: number;
  windDirectionDeg: number;
  windSpeedKt: number;
  headwindKt: number;
  crosswindKt: number;
  tasKt: number;
  groundSpeedKt: number;
  fuelFlowPph?: number;
  /** Nautical miles flown per pound of fuel (ground speed / fuel flow). */
  nmPerLb?: number;
  tripTimeMin?: number;
  tripFuelLbs?: number;
}

export interface OptimalAltitudeResult {
  recommendedFlightLevel: number;
  bestForSpeedFlightLevel: number;
  /** Best NM per pound among the levels that give a fuel flow; null when none does. */
  bestForFuelFlightLevel: number | null;
  levels: LevelAnalysis[];
  explanation: string;
}

function analyze(input: CalculateOptimalAltitudeInput, level: CruiseLevel): LevelAnalysis {
  const tasKt = level.tasKt ?? input.tasKt;
  const wind = windComponents({ tasKt, trackDeg: input.trueCourseDeg, ...level });
  const flies = wind.groundSpeedKt > 0;
  const hours =
    input.routeDistanceNm !== undefined && flies
      ? input.routeDistanceNm / wind.groundSpeedKt
      : undefined;
  const fuelFlow = level.fuelFlowPph;
  return {
    flightLevel: level.flightLevel,
    windDirectionDeg: level.windDirectionDeg,
    windSpeedKt: level.windSpeedKt,
    headwindKt: round(wind.headwindKt),
    crosswindKt: round(wind.crosswindKt),
    tasKt,
    groundSpeedKt: round(wind.groundSpeedKt),
    fuelFlowPph: fuelFlow,
    nmPerLb: fuelFlow && flies ? round(wind.groundSpeedKt / fuelFlow, 3) : undefined,
    tripTimeMin: hours === undefined ? undefined : round(hours * 60),
    tripFuelLbs: hours === undefined || !fuelFlow ? undefined : round(hours * fuelFlow),
  };
}

const best = (levels: LevelAnalysis[], value: (level: LevelAnalysis) => number) =>
  levels.reduce((winner, level) => (value(level) > value(winner) ? level : winner));

/**
 * Cruise level comparison by ground speed (wind triangle) and, with fuel flows, by NM per pound
 * (specific range). Recommends the best specific range when every level gives a fuel flow, else the
 * best ground speed (a level without a fuel flow cannot be compared on fuel).
 */
export function calculateOptimalAltitude(
  input: CalculateOptimalAltitudeInput,
): OptimalAltitudeResult {
  const levels = input.levels
    .map((level) => analyze(input, level))
    .sort((first, second) => first.flightLevel - second.flightLevel);
  const fastest = best(levels, (level) => level.groundSpeedKt);
  if (fastest.groundSpeedKt === 0)
    throw new Error("The wind stops all progress at every level: no ground speed.");
  const withFuel = levels.filter((level) => level.nmPerLb !== undefined);
  const thriftiest = withFuel.length > 0 ? best(withFuel, (level) => level.nmPerLb ?? 0) : null;
  const isFuelComplete = withFuel.length === levels.length;
  const recommended = isFuelComplete && thriftiest ? thriftiest : fastest;
  const fl = (level: LevelAnalysis) => `FL${String(level.flightLevel).padStart(3, "0")}`;
  return {
    recommendedFlightLevel: recommended.flightLevel,
    bestForSpeedFlightLevel: fastest.flightLevel,
    bestForFuelFlightLevel: thriftiest?.flightLevel ?? null,
    levels,
    explanation:
      `Fastest: ${fl(fastest)} at ${String(fastest.groundSpeedKt)} kt ground speed. ` +
      (thriftiest
        ? `Most NM per pound: ${fl(thriftiest)} (${String(thriftiest.nmPerLb)} NM/lb). `
        : "") +
      (thriftiest && !isFuelComplete
        ? "Some levels have no fuel flow, so the recommendation goes by ground speed. "
        : "") +
      `Recommended: ${fl(recommended)}.`,
  };
}
