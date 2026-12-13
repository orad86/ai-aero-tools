import { round } from "../../../utils/geodesy";
import type { CalculateFuelProfileInput } from "./schema";

export interface FlightPhase {
  phase: "climb" | "cruise" | "descent";
  startAltitudeFt: number;
  endAltitudeFt: number;
  distanceNm: number;
  timeMin: number;
  fuelLbs: number;
  speedKt: number;
}

export interface FuelProfileResult {
  phases: FlightPhase[];
  totalFuelLbs: number;
  totalTimeMin: number;
  topOfClimbNm: number;
  topOfDescentNm: number;
  cruiseDistanceNm: number;
  /** Highest altitude flown: the cruise altitude, or lower when the route is too short to reach it. */
  topAltitudeFt: number;
  isCruiseAltitudeReached: boolean;
  explanation: string;
}

interface PhaseRate {
  rateFpm: number;
  speedKt: number;
  fuelFlowPph: number;
}

/** Nautical miles covered per foot climbed or descended. */
const nmPerFt = (rate: PhaseRate) => rate.speedKt / (60 * rate.rateFpm);

interface PhaseSpec {
  name: FlightPhase["phase"];
  fromFt: number;
  toFt: number;
  distanceNm: number;
  rate: { speedKt: number; fuelFlowPph: number };
}

function phase({ name, fromFt, toFt, distanceNm, rate }: PhaseSpec): FlightPhase {
  const hours = distanceNm / rate.speedKt;
  return {
    phase: name,
    startAltitudeFt: round(fromFt),
    endAltitudeFt: round(toFt),
    distanceNm: round(distanceNm, 1),
    timeMin: round(hours * 60),
    fuelLbs: round(hours * rate.fuelFlowPph),
    speedKt: rate.speedKt,
  };
}

/**
 * The highest altitude the route allows: climb and descent distance add up to the route,
 * a·(h − dep) + b·(h − dest) = D, with a, b the NM per foot of climb and descent.
 */
function topAltitudeFt(
  input: CalculateFuelProfileInput,
  climb: PhaseRate,
  descent: PhaseRate,
): number {
  const a = nmPerFt(climb);
  const b = nmPerFt(descent);
  const reachable =
    (input.routeDistanceNm + a * input.departureElevationFt + b * input.destinationElevationFt) /
    (a + b);
  const top = Math.min(input.cruiseAltitudeFt, reachable);
  if (top < Math.max(input.departureElevationFt, input.destinationElevationFt))
    throw new Error(
      "The route is too short to climb to the destination elevation at this climb rate.",
    );
  return top;
}

interface CruiseStep {
  fromNm: number;
  altitudeFt: number;
  speedKt: number;
  fuelFlowPph: number;
}

/** Cruise conditions in order: performance.cruise* from top of climb, then each segment's. */
function cruiseSteps(input: CalculateFuelProfileInput, tocNm: number, topFt: number): CruiseStep[] {
  const p = input.performance;
  const steps: CruiseStep[] = [
    {
      fromNm: tocNm,
      altitudeFt: topFt,
      speedKt: p.cruiseSpeedKt,
      fuelFlowPph: p.cruiseFuelFlowPph,
    },
  ];
  for (const segment of input.cruiseSegments ?? []) {
    const previous = steps[steps.length - 1] ?? steps[0];
    steps.push({
      fromNm: segment.fromNm,
      altitudeFt: segment.altitudeFt ?? previous?.altitudeFt ?? topFt,
      speedKt: segment.speedKt ?? previous?.speedKt ?? p.cruiseSpeedKt,
      fuelFlowPph: segment.fuelFlowPph,
    });
  }
  return steps;
}

/** Each cruise segment must start after top of climb and before top of descent. */
function checkSteps(steps: readonly CruiseStep[], todNm: number): void {
  const [first, ...later] = steps;
  for (const step of later) {
    const at = `cruiseSegments: fromNm ${String(step.fromNm)}`;
    if (step.fromNm <= (first?.fromNm ?? 0))
      throw new Error(
        `${at} is in the climb (top of climb ${String(round(first?.fromNm ?? 0, 1))} NM).`,
      );
    if (step.fromNm >= todNm)
      throw new Error(`${at} is past top of descent (${String(round(todNm, 1))} NM).`);
  }
}

/** One cruise phase per step, each ending where the next starts (the last at top of descent). */
function cruisePhases(steps: readonly CruiseStep[], todNm: number): FlightPhase[] {
  checkSteps(steps, todNm);
  return steps.flatMap((step, index) => {
    const distanceNm = (steps[index + 1]?.fromNm ?? todNm) - step.fromNm;
    if (distanceNm <= 0) return [];
    const altitude = { fromFt: step.altitudeFt, toFt: step.altitudeFt };
    return [phase({ name: "cruise", ...altitude, distanceNm, rate: step })];
  });
}

/** The climb, cruise (when there is room) and descent phases up to and down from topFt. */
function phasesFor(input: CalculateFuelProfileInput, climb: PhaseRate, descent: PhaseRate) {
  const hasSegments = input.cruiseSegments !== undefined;
  const topFt = hasSegments ? input.cruiseAltitudeFt : topAltitudeFt(input, climb, descent);
  const climbNm = (topFt - input.departureElevationFt) * nmPerFt(climb);
  const steps = cruiseSteps(input, climbNm, topFt);
  const lastFt = steps[steps.length - 1]?.altitudeFt ?? topFt;
  if (lastFt < input.destinationElevationFt)
    throw new Error("cruiseSegments: the last altitude is below the destination elevation.");
  const descentNm = (lastFt - input.destinationElevationFt) * nmPerFt(descent);
  const todNm = input.routeDistanceNm - descentNm;
  if (hasSegments && todNm < climbNm)
    throw new Error(
      "The route is too short to climb to cruiseAltitudeFt and descend from the last cruise segment: drop cruiseSegments.",
    );
  const phases = [
    phase({
      name: "climb",
      fromFt: input.departureElevationFt,
      toFt: topFt,
      distanceNm: climbNm,
      rate: climb,
    }),
    ...cruisePhases(steps, todNm),
    phase({
      name: "descent",
      fromFt: lastFt,
      toFt: input.destinationElevationFt,
      distanceNm: descentNm,
      rate: descent,
    }),
  ];
  const cruiseNm = Math.max(0, todNm - climbNm);
  const highestFt = Math.max(...steps.map((step) => step.altitudeFt));
  return { phases, topFt, highestFt, climbNm, descentNm, cruiseNm, steps: steps.length };
}

/**
 * Climb / cruise / descent fuel and time from phase performance (FAA-H-8083-25C ch. 11,
 * time-fuel-distance to climb). Ground speeds are taken as given; there is no wind model.
 */
export function calculateFuelProfile(input: CalculateFuelProfileInput): FuelProfileResult {
  const p = input.performance;
  if (input.cruiseAltitudeFt < Math.max(input.departureElevationFt, input.destinationElevationFt))
    throw new Error("cruiseAltitudeFt is below the departure or destination elevation.");
  const climb = {
    rateFpm: p.climbRateFpm,
    speedKt: p.climbSpeedKt,
    fuelFlowPph: p.climbFuelFlowPph,
  };
  const descent = {
    rateFpm: p.descentRateFpm,
    speedKt: p.descentSpeedKt,
    fuelFlowPph: p.descentFuelFlowPph,
  };
  const { phases, topFt, highestFt, climbNm, descentNm, cruiseNm, steps } = phasesFor(
    input,
    climb,
    descent,
  );
  const totalFuelLbs = phases.reduce((sum, item) => sum + item.fuelLbs, 0);
  const totalTimeMin = phases.reduce((sum, item) => sum + item.timeMin, 0);
  const isReached = topFt >= input.cruiseAltitudeFt;
  const stepNote =
    steps > 1
      ? `${String(steps)} cruise segments; each level change is taken as instant (its climb fuel is not planned). `
      : "";
  const shortNote = isReached
    ? ""
    : `Route too short for ${String(input.cruiseAltitudeFt)} ft: tops out at ${String(round(topFt))} ft. `;
  return {
    phases,
    totalFuelLbs,
    totalTimeMin,
    topOfClimbNm: round(climbNm, 1),
    topOfDescentNm: round(input.routeDistanceNm - descentNm, 1),
    cruiseDistanceNm: round(cruiseNm, 1),
    topAltitudeFt: round(highestFt),
    isCruiseAltitudeReached: isReached,
    explanation:
      shortNote +
      stepNote +
      `Climb ${String(round(climbNm))} NM, cruise ${String(round(cruiseNm))} NM, descent ${String(round(descentNm))} NM. ` +
      `Total ${String(totalFuelLbs)} lbs, ${String(totalTimeMin)} min.`,
  };
}
