// calculate_pet: point of equal time along a route.

import { defineTool } from "../../define-tool";
import { calculatePet } from "./logic";
import { calculatePetInput } from "./schema";

export const calculatePetTool = defineTool({
  name: "calculate_pet",
  description:
    "Point of equal time (PET): where continuing to the destination and returning to the departure take the same time. " +
    "Inputs: routePoints (departure to destination) and the outbound and inbound ground speeds (wind-corrected). " +
    "Returns position, nearestIdentifier, distanceFromDepartureNm, distanceToDestinationNm, timeToDestinationMin, timeToDepartureMin, percentAlongRoute, totalDistanceNm. " +
    "Pairs well with: calculate_pnr, calculate_e6b (ground speeds).",
  input: calculatePetInput,
  example: {
    routePoints: [
      { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
      { latitude: 34.875, longitude: 33.6249, identifier: "LCLK" },
    ],
    groundSpeedOutboundKt: 140,
    groundSpeedInboundKt: 160,
  },
  run: calculatePet,
});

export { calculatePetInput } from "./schema";
export type { CalculatePetInput } from "./schema";
export type { PetResult } from "./logic";
