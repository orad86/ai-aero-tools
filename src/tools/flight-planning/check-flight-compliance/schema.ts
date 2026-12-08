import { z } from "zod";

import { feet, icao, pounds, poundsPerHour } from "../shared/schemas";

const ceilingFt = feet("Forecast ceiling, feet above the airport", 0, 60_000).optional();
const visibilitySm = z
  .number()
  .min(0)
  .max(100)
  .optional()
  .describe("Forecast visibility, statute miles");

export const FLIGHT_RULES = ["IFR", "VFR"] as const;
export const OPERATION_TYPES = ["part91", "part121", "part135"] as const;

export const checkFlightComplianceInput = z.object({
  flightRules: z.enum(FLIGHT_RULES).describe("IFR or VFR"),
  operationType: z
    .enum(OPERATION_TYPES)
    .default("part91")
    .describe(
      "Operating rules: part91 (general aviation), part135 (commuter / on-demand), part121 (domestic airline)",
    ),
  isNight: z.boolean().default(false).describe("VFR at night (45-minute reserve instead of 30)"),
  destinationForecast: z
    .object({
      ceilingFt,
      visibilitySm,
      hasInstrumentApproach: z
        .boolean()
        .default(true)
        .describe("The destination has a standard instrument approach"),
    })
    .default({ hasInstrumentApproach: true })
    .describe("Destination forecast from 1 hour before to 1 hour after the ETA (IFR only)"),
  alternateIcao: icao.optional().describe("Filed alternate, e.g. LLHA"),
  alternateForecast: z
    .object({
      ceilingFt,
      visibilitySm,
      hasPrecisionApproach: z
        .boolean()
        .default(false)
        .describe("The alternate has a precision approach (ILS)"),
    })
    .optional()
    .describe("Alternate forecast at the ETA there (IFR only)"),
  fuelOnboardLbs: pounds("Usable fuel on board at departure, pounds"),
  tripFuelLbs: pounds("Fuel from departure to the destination, pounds"),
  alternateFuelLbs: pounds("Fuel from the destination to the alternate, pounds").default(0),
  cruiseFuelFlowPph: poundsPerHour(
    "Fuel flow at normal cruise, pounds per hour (sets the reserve)",
  ),
  holdingFuelLbs: pounds("Extra holding fuel the operator requires, pounds").default(0),
  contingencyFuelLbs: pounds("Contingency fuel the operator requires, pounds").default(0),
});

export type CheckFlightComplianceInput = z.output<typeof checkFlightComplianceInput>;
