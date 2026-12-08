import { round, type GeoPoint } from "../../../utils/geodesy";
import { legDistancesNm, positionAlongRoute } from "../shared/route";
import type { CalculatePnrInput } from "./schema";

export interface PnrResult {
  position: GeoPoint;
  nearestIdentifier?: string;
  distanceFromDepartureNm: number;
  distanceToDestinationNm: number;
  fuelAtPnrLbs: number;
  /** Fuel to fly back from the PNR, plus the reserve. */
  fuelToReturnLbs: number;
  timeToPnrMin: number;
  percentAlongRoute: number;
  totalDistanceNm: number;
  /** Fuel left over (beyond the reserve) when turning back at the reported point. */
  marginLbs: number;
  /** True when a return is possible from anywhere on the route: the PNR lies beyond the destination. */
  pnrBeyondDestination: boolean;
  /** PNR distance from departure, not capped at the route length. */
  pnrDistanceNm: number;
  explanation: string;
}

/**
 * Point of no return: the furthest distance D from which the aircraft can still fly back with the
 * reserve intact. Usable fuel = D × (FF_out / GS_out + FF_in / GS_in), so
 * D = (fuel on board − reserve) / (FF_out / GS_out + FF_in / GS_in).
 */
export function calculatePnr(input: CalculatePnrInput): PnrResult {
  const { routePoints, groundSpeedOutboundKt: gsOut, groundSpeedInboundKt: gsIn } = input;
  const {
    fuelOnboardLbs,
    fuelFlowOutboundPph: ffOut,
    fuelFlowInboundPph: ffIn,
    reserveFuelLbs,
  } = input;
  const totalNm = legDistancesNm(routePoints).reduce((sum, leg) => sum + leg, 0);
  const pnrNm = (fuelOnboardLbs - reserveFuelLbs) / (ffOut / gsOut + ffIn / gsIn);
  const pointNm = Math.min(pnrNm, totalNm);
  const { position, nearestIdentifier } = positionAlongRoute(routePoints, pointNm);
  const fuelAtPointLbs = fuelOnboardLbs - (pointNm / gsOut) * ffOut;
  const fuelToReturnLbs = (pointNm / gsIn) * ffIn + reserveFuelLbs;
  const beyond = pnrNm > totalNm;
  const percent = totalNm === 0 ? 0 : (pointNm / totalNm) * 100;
  return {
    position,
    nearestIdentifier,
    distanceFromDepartureNm: round(pointNm, 1),
    distanceToDestinationNm: round(totalNm - pointNm, 1),
    fuelAtPnrLbs: round(fuelAtPointLbs),
    fuelToReturnLbs: round(fuelToReturnLbs),
    timeToPnrMin: round((pointNm / gsOut) * 60),
    percentAlongRoute: round(percent, 1),
    totalDistanceNm: round(totalNm, 1),
    marginLbs: round(fuelAtPointLbs - fuelToReturnLbs),
    pnrBeyondDestination: beyond,
    pnrDistanceNm: round(pnrNm, 1),
    explanation: beyond
      ? `The PNR (${pnrNm.toFixed(1)} NM) lies beyond the destination (${totalNm.toFixed(1)} NM): a return to the departure with the reserve intact is possible from anywhere on this route. Over the destination: ${fuelAtPointLbs.toFixed(0)} lb on board, ${fuelToReturnLbs.toFixed(0)} lb needed to return with the reserve.`
      : `PNR is ${pointNm.toFixed(1)} NM from departure (${percent.toFixed(0)}% along the route), with ${fuelAtPointLbs.toFixed(0)} lb on board and ${fuelToReturnLbs.toFixed(0)} lb needed to return with the reserve. Beyond it, the fuel no longer covers a return to the departure.`,
  };
}
