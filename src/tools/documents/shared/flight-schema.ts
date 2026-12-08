// The flight the document tools take: the fields of the ICAO flight plan (ICAO Doc 4444, PANS-ATM,
// Appendix 2), in the package's names and units. Nothing is filled in for the caller: a field left
// out prints blank on the forms, and the ICAO message lists it under missingFields.

import { z } from "zod";

import { parseField18, startsWithIndicator, type Field18Indicator } from "./field18";

const upper = (value: string) => value.toUpperCase();

/** A 4-letter ICAO location indicator, or ZZZZ when the place has none (Field 18 then names it). */
export const locationSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{4}$/, "a 4-letter ICAO location indicator, or ZZZZ")
  .transform(upper);

/** HHMM, 0000-2359. */
export const hhmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3])[0-5]\d$/, "HHMM, 0000-2359, e.g. 0930");

/** Field 19 (supplementary information): on the form, never in the ICAO message. */
const supplementarySchema = z
  .object({
    enduranceMin: z
      .number()
      .int()
      .min(1)
      .max(5999)
      .optional()
      .describe("Fuel endurance, minutes (E/)"),
    personsOnBoard: z
      .union([z.number().int().min(1).max(999), z.literal("TBN")])
      .optional()
      .describe("Persons on board, or TBN (to be notified) (P/)"),
    emergencyRadios: z
      .array(z.enum(["UHF", "VHF", "ELT"]))
      .max(3)
      .optional()
      .describe("Emergency radios carried (R/)"),
    survivalEquipment: z
      .array(z.enum(["polar", "desert", "maritime", "jungle"]))
      .max(4)
      .optional()
      .describe("Survival equipment carried (S/)"),
    lifeJackets: z
      .array(z.enum(["light", "fluorescent", "uhf", "vhf"]))
      .max(4)
      .optional()
      .describe("Life jacket equipment (J/)"),
    dinghies: z
      .object({
        count: z.number().int().min(1).max(99),
        capacity: z.number().int().min(1).max(999).describe("Total persons the dinghies carry"),
        isCovered: z.boolean(),
        color: z.string().trim().min(1).max(40),
      })
      .optional()
      .describe("Dinghies (D/)"),
    aircraftColorAndMarkings: z.string().trim().min(1).max(100).optional().describe("A/"),
    remarks: z.string().trim().min(1).max(200).optional().describe("N/"),
    pilotInCommand: z.string().trim().min(1).max(60).optional().describe("C/"),
  })
  .describe("Field 19, supplementary information (printed on the form only)");

const flightObject = z.object({
  aircraftId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{2,7}$/, "2-7 letters or digits, no hyphen")
    .transform(upper)
    .describe("Field 7: callsign or registration without hyphen, e.g. 4XCGB or ELY001"),
  flightRules: z
    .enum(["I", "V", "Y", "Z"])
    .describe("Field 8: I IFR, V VFR, Y IFR then VFR, Z VFR then IFR"),
  flightType: z
    .enum(["S", "N", "G", "M", "X"])
    .describe("Field 8: S scheduled, N non-scheduled, G general aviation, M military, X other"),
  numberOfAircraft: z
    .number()
    .int()
    .min(1)
    .max(99)
    .optional()
    .describe("Field 9, formation flights only"),
  aircraftType: z
    .string()
    .trim()
    .regex(/^[A-Za-z][A-Za-z0-9]{1,3}$/, "an ICAO type designator (Doc 8643), or ZZZZ")
    .transform(upper)
    .describe(
      "Field 9: ICAO type designator, e.g. C172, B738 (ZZZZ needs TYP/ in otherInformation)",
    ),
  wakeTurbulence: z.enum(["L", "M", "H", "J"]).describe("Field 9: wake turbulence category"),
  equipment: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{1,40}$/, "equipment letters, e.g. SDFGRY")
    .transform(upper)
    .optional()
    .describe("Field 10a: radio, navigation and approach equipment, e.g. SDFGRY"),
  surveillance: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{1,20}$/, "surveillance letters, e.g. S or EB1")
    .transform(upper)
    .optional()
    .describe("Field 10b: surveillance equipment, e.g. S, EB1 or N"),
  departureIcao: locationSchema.describe("Field 13: departure aerodrome (ZZZZ needs DEP/)"),
  offBlockTime: hhmmSchema.optional().describe("Field 13: estimated off-block time, HHMM UTC"),
  flightDate: z.iso.date().optional().describe("Date of flight, YYYY-MM-DD UTC (printed as DOF/)"),
  cruiseTasKt: z
    .number()
    .int()
    .min(1)
    .max(9999)
    .optional()
    .describe("Field 15: cruising true airspeed, knots"),
  cruiseMach: z
    .number()
    .min(0.01)
    .max(9.99)
    .optional()
    .describe("Field 15: cruising Mach number, instead of cruiseTasKt"),
  cruiseLevel: z
    .string()
    .trim()
    .regex(/^(F\d{3}|A\d{3}|S\d{4}|M\d{4}|VFR)$/i, "F350, A045, S1130, M0840 or VFR")
    .transform(upper)
    .optional()
    .describe("Field 15: cruising level, e.g. F350, A045 or VFR"),
  routeString: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .regex(/^[A-Za-z0-9/ ]+$/, "route elements separated by spaces, e.g. DCT BGN L53 DCT")
    .transform(upper)
    .optional()
    .describe("Field 15: route, e.g. DCT BGN UL53 BINKI DCT"),
  destinationIcao: locationSchema.describe("Field 16: destination aerodrome (ZZZZ needs DEST/)"),
  totalEetMin: z
    .number()
    .int()
    .min(1)
    .max(5999)
    .optional()
    .describe("Field 16: total estimated elapsed time, minutes"),
  alternateIcao: locationSchema.optional().describe("Field 16: destination alternate"),
  secondAlternateIcao: locationSchema.optional().describe("Field 16: second destination alternate"),
  registration: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{2,10}$/, "a registration such as 4X-CGB")
    .transform(upper)
    .optional()
    .describe("Aircraft registration, e.g. 4X-CGB (REG/ when it differs from aircraftId)"),
  otherInformation: z
    .string()
    .trim()
    .min(1)
    .max(1500)
    .regex(/^[A-Za-z0-9 /.,:?'+=]+$/, "Field 18 items without hyphens or brackets")
    .transform(upper)
    .refine(startsWithIndicator, {
      error: "starts with a Field 18 indicator, e.g. PBN/B2 RMK/TRAINING",
    })
    .optional()
    .describe(
      "Field 18: other information, e.g. PBN/B2 OPR/AEROCLUB RMK/TRAINING (DOF/ and REG/ are added)",
    ),
  supplementary: supplementarySchema.optional(),
});

type FlightObject = z.output<typeof flightObject>;

/** Field 18 indicators a ZZZZ in a field requires (Doc 4444, Appendix 2). */
const ZZZZ_NEEDS: { field: keyof FlightObject; indicator: Field18Indicator }[] = [
  { field: "aircraftType", indicator: "TYP" },
  { field: "departureIcao", indicator: "DEP" },
  { field: "destinationIcao", indicator: "DEST" },
  { field: "alternateIcao", indicator: "ALTN" },
  { field: "secondAlternateIcao", indicator: "ALTN" },
];

function checkFlight(flight: FlightObject, context: z.RefinementCtx): void {
  if (flight.cruiseTasKt !== undefined && flight.cruiseMach !== undefined)
    context.addIssue({
      code: "custom",
      path: ["cruiseMach"],
      message: "give cruiseTasKt or cruiseMach, not both",
    });
  const indicators = parseField18(flight.otherInformation ?? "").map((item) => item.indicator);
  for (const { field, indicator } of ZZZZ_NEEDS) {
    if (flight[field] === "ZZZZ" && !indicators.includes(indicator))
      context.addIssue({
        code: "custom",
        path: ["otherInformation"],
        message: `${field} ZZZZ needs ${indicator}/ in otherInformation`,
      });
  }
}

/** The flight, inline: ICAO flight plan fields 7 to 19. */
export const flightSchema = flightObject.superRefine(checkFlight);

export type FlightInput = z.output<typeof flightSchema>;

/** A valid flight for examples and tests: a VFR C172 from Herzliya to Haifa. */
export const EXAMPLE_FLIGHT = {
  aircraftId: "4XCGB",
  flightRules: "V",
  flightType: "G",
  aircraftType: "C172",
  wakeTurbulence: "L",
  equipment: "SDFGY",
  surveillance: "S",
  departureIcao: "LLHZ",
  offBlockTime: "0800",
  flightDate: "2026-12-10",
  cruiseTasKt: 110,
  cruiseLevel: "A035",
  routeString: "DCT",
  destinationIcao: "LLHA",
  totalEetMin: 35,
  alternateIcao: "LLHZ",
  supplementary: { enduranceMin: 270, personsOnBoard: 2, pilotInCommand: "D. Cohen" },
} as const satisfies z.input<typeof flightSchema>;
