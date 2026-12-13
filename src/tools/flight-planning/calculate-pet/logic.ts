import { round, type GeoPoint } from "../../../utils/geodesy";
import { legDistancesNm, positionAlongRoute } from "../shared/route";
import { equalTimePoint, type Airport, type EtpScenario, type Scenario } from "./etp";
import type { CalculatePetInput } from "./schema";

export interface Etp {
  /** The airport behind the ETP and the one ahead of it. */
  from: string;
  to: string;
  scenarios: EtpScenario[];
  /** The scenario needing the most fuel (the longest time without fuel flows). */
  criticalScenario: string;
}

export interface PetResult {
  position: GeoPoint;
  nearestIdentifier?: string;
  distanceFromDepartureNm: number;
  distanceToDestinationNm: number;
  timeToDestinationMin: number;
  timeToDepartureMin: number;
  percentAlongRoute: number;
  totalDistanceNm: number;
  /** One per pair of airports: departure and destination, or each consecutive pair of alternates. */
  etps: Etp[];
  explanation: string;
}

/** The scenarios given, or one from the outbound / inbound ground speeds. */
function scenariosOf(input: CalculatePetInput): Scenario[] {
  if (input.scenarios) return input.scenarios;
  return [
    {
      name: "given ground speeds",
      groundSpeedOnwardKt: input.groundSpeedOutboundKt ?? 0,
      groundSpeedBackKt: input.groundSpeedInboundKt ?? 0,
    },
  ];
}

/** Departure ↔ destination along the route: D × GS_back / (GS_onward + GS_back) from departure. */
function alongRoute(input: CalculatePetInput, scenario: Scenario): EtpScenario {
  const totalNm = legDistancesNm(input.routePoints).reduce((sum, leg) => sum + leg, 0);
  const { groundSpeedOnwardKt: onward, groundSpeedBackKt: back } = scenario;
  const fromDepartureNm = (totalNm * back) / (onward + back);
  const { position, nearestIdentifier } = positionAlongRoute(input.routePoints, fromDepartureNm);
  const timeMin = (fromDepartureNm / back) * 60;
  return {
    name: scenario.name,
    position,
    nearestIdentifier,
    distanceFromDepartureNm: round(fromDepartureNm, 1),
    distanceBackNm: round(fromDepartureNm, 1),
    distanceOnwardNm: round(totalNm - fromDepartureNm, 1),
    timeMin: round(timeMin),
    fuelLbs:
      scenario.fuelFlowPph === undefined ? null : round((timeMin / 60) * scenario.fuelFlowPph),
  };
}

function critical(scenarios: readonly EtpScenario[]): string {
  const hasFuel = scenarios.every((scenario) => scenario.fuelLbs !== null);
  const cost = (scenario: EtpScenario) => (hasFuel ? (scenario.fuelLbs ?? 0) : scenario.timeMin);
  return scenarios.reduce((worst, scenario) => (cost(scenario) > cost(worst) ? scenario : worst))
    .name;
}

const pairName = (point: { identifier?: string } | undefined, fallback: string) =>
  point?.identifier ?? fallback;

function etpsOf(input: CalculatePetInput, scenarios: readonly Scenario[]): Etp[] {
  const { alternates, routePoints } = input;
  if (!alternates) {
    const found = scenarios.map((scenario) => alongRoute(input, scenario));
    return [
      {
        from: pairName(routePoints[0], "departure"),
        to: pairName(routePoints[routePoints.length - 1], "destination"),
        scenarios: found,
        criticalScenario: critical(found),
      },
    ];
  }
  return alternates.slice(1).map((onward, index) => {
    const back: Airport = alternates[index] ?? onward;
    const found = scenarios.map((scenario) =>
      equalTimePoint(routePoints, { back, onward }, scenario),
    );
    return {
      from: back.identifier,
      to: onward.identifier,
      scenarios: found,
      criticalScenario: critical(found),
    };
  });
}

/**
 * Point of equal time: distance from departure D × GS_home / (GS_out + GS_home), where continuing
 * and turning back take the same time (FAA-H-8083-15, overwater operations). Between en-route
 * alternates, the point along the route equally far in time from each, diverting direct.
 */
export function calculatePet(input: CalculatePetInput): PetResult {
  const scenarios = scenariosOf(input);
  const [first] = scenarios;
  if (!first) throw new Error("Give ground speeds or scenarios.");
  const pet = alongRoute(input, first);
  const totalNm = pet.distanceBackNm + pet.distanceOnwardNm;
  const percent = totalNm === 0 ? 0 : (pet.distanceFromDepartureNm / totalNm) * 100;
  const etps = etpsOf(input, scenarios);
  const timeToDestinationMin = (pet.distanceOnwardNm / first.groundSpeedOnwardKt) * 60;
  return {
    position: pet.position,
    nearestIdentifier: pet.nearestIdentifier,
    distanceFromDepartureNm: pet.distanceFromDepartureNm,
    distanceToDestinationNm: pet.distanceOnwardNm,
    timeToDestinationMin: round(timeToDestinationMin),
    timeToDepartureMin: pet.timeMin,
    percentAlongRoute: round(percent, 1),
    totalDistanceNm: round(totalNm, 1),
    etps,
    explanation:
      `PET is ${pet.distanceFromDepartureNm.toFixed(1)} NM from departure (${percent.toFixed(0)}% along the route). ` +
      `From there: ${timeToDestinationMin.toFixed(0)} min to the destination at ${String(first.groundSpeedOnwardKt)} kt, ` +
      `${pet.timeMin.toFixed(0)} min back at ${String(first.groundSpeedBackKt)} kt.` +
      (input.alternates
        ? ` ${String(etps.length)} ETPs between the alternates, diverting direct.`
        : ""),
  };
}
