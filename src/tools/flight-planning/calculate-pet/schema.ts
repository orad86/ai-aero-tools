import { z } from "zod";

import {
  identifier,
  latitude,
  longitude,
  positiveKnots,
  poundsPerHour,
  routePoints,
} from "../shared/schemas";

const airport = z.object({ identifier, latitude, longitude });

const scenario = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .describe("Scenario name, e.g. engine out or depressurised"),
  groundSpeedOnwardKt: positiveKnots(
    "Ground speed toward the next airport (the destination by default), knots, in this scenario",
  ),
  groundSpeedBackKt: positiveKnots(
    "Ground speed toward the previous airport (the departure by default), knots, in this scenario",
  ),
  fuelFlowPph: poundsPerHour(
    "Fuel flow in this scenario, pounds per hour (gives the critical fuel)",
  ).optional(),
});

export const calculatePetInput = z
  .object({
    routePoints,
    groundSpeedOutboundKt: positiveKnots(
      "Ground speed toward the destination, knots (TAS corrected for wind)",
    ).optional(),
    groundSpeedInboundKt: positiveKnots(
      "Ground speed back toward the departure, knots (TAS corrected for wind)",
    ).optional(),
    alternates: z
      .array(airport)
      .min(2)
      .max(12)
      .optional()
      .describe(
        "Diversion airports in route order (e.g. EINN, BIKF, CYQX): an equal-time point between each consecutive pair, diverting direct. Omit: departure and destination, along the route",
      ),
    scenarios: z
      .array(scenario)
      .min(1)
      .max(6)
      .optional()
      .describe(
        "Failure scenarios (e.g. all engines, engine out, depressurised), each with its ground speeds and fuel flow: one ETP each, and the critical one",
      ),
  })
  .refine(
    (input) =>
      input.scenarios !== undefined ||
      (input.groundSpeedOutboundKt !== undefined && input.groundSpeedInboundKt !== undefined),
    {
      error: "give groundSpeedOutboundKt and groundSpeedInboundKt, or scenarios",
      path: ["groundSpeedOutboundKt"],
    },
  );

export type CalculatePetInput = z.output<typeof calculatePetInput>;
