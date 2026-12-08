import { z } from "zod";

import { positiveKnots, routePoints } from "../shared/schemas";

export const calculatePetInput = z.object({
  routePoints,
  groundSpeedOutboundKt: positiveKnots(
    "Ground speed toward the destination, knots (TAS corrected for wind)",
  ),
  groundSpeedInboundKt: positiveKnots(
    "Ground speed back toward the departure, knots (TAS corrected for wind)",
  ),
});

export type CalculatePetInput = z.output<typeof calculatePetInput>;
