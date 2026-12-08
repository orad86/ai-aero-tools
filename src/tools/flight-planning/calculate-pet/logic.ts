import { round, type GeoPoint } from "../../../utils/geodesy";
import { legDistancesNm, positionAlongRoute } from "../shared/route";
import type { CalculatePetInput } from "./schema";

export interface PetResult {
  position: GeoPoint;
  nearestIdentifier?: string;
  distanceFromDepartureNm: number;
  distanceToDestinationNm: number;
  timeToDestinationMin: number;
  timeToDepartureMin: number;
  percentAlongRoute: number;
  totalDistanceNm: number;
  explanation: string;
}

/**
 * Point of equal time: distance from departure D × GS_home / (GS_out + GS_home), where
 * continuing and turning back take the same time (FAA-H-8083-15, chapter on overwater operations;
 * ICAO Doc 8168 equal-time point).
 */
export function calculatePet(input: CalculatePetInput): PetResult {
  const { routePoints, groundSpeedOutboundKt: outbound, groundSpeedInboundKt: inbound } = input;
  const totalNm = legDistancesNm(routePoints).reduce((sum, leg) => sum + leg, 0);
  const fromDepartureNm = (totalNm * inbound) / (outbound + inbound);
  const toDestinationNm = totalNm - fromDepartureNm;
  const { position, nearestIdentifier } = positionAlongRoute(routePoints, fromDepartureNm);
  const timeToDestinationMin = (toDestinationNm / outbound) * 60;
  const timeToDepartureMin = (fromDepartureNm / inbound) * 60;
  const percent = totalNm === 0 ? 0 : (fromDepartureNm / totalNm) * 100;
  return {
    position,
    nearestIdentifier,
    distanceFromDepartureNm: round(fromDepartureNm, 1),
    distanceToDestinationNm: round(toDestinationNm, 1),
    timeToDestinationMin: round(timeToDestinationMin),
    timeToDepartureMin: round(timeToDepartureMin),
    percentAlongRoute: round(percent, 1),
    totalDistanceNm: round(totalNm, 1),
    explanation:
      `PET is ${fromDepartureNm.toFixed(1)} NM from departure (${percent.toFixed(0)}% along the route). ` +
      `From there: ${timeToDestinationMin.toFixed(0)} min to the destination at ${String(outbound)} kt, ` +
      `${timeToDepartureMin.toFixed(0)} min back at ${String(inbound)} kt.`,
  };
}
