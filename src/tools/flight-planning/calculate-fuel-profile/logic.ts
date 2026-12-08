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

/** The climb, cruise (when there is room) and descent phases up to and down from topFt. */
function phasesFor(input: CalculateFuelProfileInput, climb: PhaseRate, descent: PhaseRate) {
  const p = input.performance;
  const topFt = topAltitudeFt(input, climb, descent);
  const climbNm = (topFt - input.departureElevationFt) * nmPerFt(climb);
  const descentNm = (topFt - input.destinationElevationFt) * nmPerFt(descent);
  const cruiseNm = Math.max(0, input.routeDistanceNm - climbNm - descentNm);
  const cruise = { speedKt: p.cruiseSpeedKt, fuelFlowPph: p.cruiseFuelFlowPph };
  const phases = [
    phase({
      name: "climb",
      fromFt: input.departureElevationFt,
      toFt: topFt,
      distanceNm: climbNm,
      rate: climb,
    }),
    ...(cruiseNm > 0
      ? [phase({ name: "cruise", fromFt: topFt, toFt: topFt, distanceNm: cruiseNm, rate: cruise })]
      : []),
    phase({
      name: "descent",
      fromFt: topFt,
      toFt: input.destinationElevationFt,
      distanceNm: descentNm,
      rate: descent,
    }),
  ];
  return { phases, topFt, climbNm, descentNm, cruiseNm };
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
  const { phases, topFt, climbNm, descentNm, cruiseNm } = phasesFor(input, climb, descent);
  const totalFuelLbs = phases.reduce((sum, item) => sum + item.fuelLbs, 0);
  const totalTimeMin = phases.reduce((sum, item) => sum + item.timeMin, 0);
  const isReached = topFt >= input.cruiseAltitudeFt;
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
    topAltitudeFt: round(topFt),
    isCruiseAltitudeReached: isReached,
    explanation:
      shortNote +
      `Climb ${String(round(climbNm))} NM, cruise ${String(round(cruiseNm))} NM, descent ${String(round(descentNm))} NM. ` +
      `Total ${String(totalFuelLbs)} lbs, ${String(totalTimeMin)} min.`,
  };
}
