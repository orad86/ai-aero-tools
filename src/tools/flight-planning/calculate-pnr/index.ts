// calculate_pnr: point of no return along a route.

import { defineTool } from "../../define-tool";
import { calculatePnr } from "./logic";
import { calculatePnrInput } from "./schema";

export const calculatePnrTool = defineTool({
  name: "calculate_pnr",
  description:
    "Point of no return (PNR): the furthest point from which the aircraft can still return to the departure with its reserve intact. " +
    "Inputs: routePoints, outbound and inbound ground speeds, fuel on board, outbound and inbound fuel flows, reserve (pounds). " +
    "Returns position, distanceFromDepartureNm, fuelAtPnrLbs, fuelToReturnLbs, timeToPnrMin, marginLbs, and pnrBeyondDestination when the return is possible from anywhere on the route. " +
    "Pairs well with: calculate_pet, calculate_fuel_profile.",
  input: calculatePnrInput,
  example: {
    routePoints: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 34.875, longitude: 33.6249, identifier: "LCLK" },
    ],
    groundSpeedOutboundKt: 120,
    groundSpeedInboundKt: 100,
    fuelOnboardLbs: 120,
    fuelFlowOutboundPph: 50,
    fuelFlowInboundPph: 50,
    reserveFuelLbs: 45,
  },
  run: calculatePnr,
});

export { calculatePnrInput } from "./schema";
export type { CalculatePnrInput } from "./schema";
export type { PnrResult } from "./logic";
