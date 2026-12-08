import { z } from "zod";

import { pounds, poundsPerHour, positiveKnots, routePoints } from "../shared/schemas";

export const calculatePnrInput = z
  .object({
    routePoints,
    groundSpeedOutboundKt: positiveKnots("Ground speed toward the destination, knots"),
    groundSpeedInboundKt: positiveKnots("Ground speed back toward the departure, knots"),
    fuelOnboardLbs: pounds("Fuel on board at departure, pounds"),
    fuelFlowOutboundPph: poundsPerHour("Fuel flow outbound, pounds per hour"),
    fuelFlowInboundPph: poundsPerHour("Fuel flow on the way back, pounds per hour"),
    reserveFuelLbs: pounds("Reserve that must remain on landing back at the departure, pounds"),
  })
  .refine((input) => input.fuelOnboardLbs > input.reserveFuelLbs, {
    error: "fuelOnboardLbs must exceed reserveFuelLbs",
    path: ["fuelOnboardLbs"],
  });

export type CalculatePnrInput = z.output<typeof calculatePnrInput>;
