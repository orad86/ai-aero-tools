// Input of generate_general_declaration: the flight plus what ICAO Annex 9 (Facilitation),
// Appendix 1 asks of a General Declaration that a flight plan does not hold.

import { z } from "zod";

import { EXAMPLE_FLIGHT, flightSchema, locationSchema } from "../shared/flight-schema";

const text = (max: number) => z.string().trim().min(1).max(max);

const crewMember = z.object({
  surname: text(60),
  givenNames: text(60),
  nationality: text(40).describe("Nationality, e.g. ISR"),
  position: z
    .enum(["PIC", "SIC", "FO", "FA", "FE", "other"])
    .describe("PIC, SIC, FO (first officer), FA (flight attendant), FE (flight engineer) or other"),
  licenseNumber: text(40).optional(),
  passportNumber: text(40).optional(),
});

const count = z.number().int().min(0).max(999);

const passengerCounts = z
  .object({
    totalOnBoard: count,
    embarkingHere: count,
    throughOnSameFlight: count,
    disembarkingHere: count,
  })
  .describe(
    "Outward: embarkingHere + throughOnSameFlight = totalOnBoard. Inward: disembarkingHere + throughOnSameFlight = totalOnBoard.",
  );

const health = z.object({
  hasIllnessOnBoard: z
    .boolean()
    .describe(
      "Anyone on board ill (other than airsickness or accident) who may have a communicable disease",
    ),
  illnessDetails: text(500).optional().describe("Required when hasIllnessOnBoard is true"),
  otherHealthConditions: text(500).optional(),
  disinsection: z
    .object({
      isPerformed: z.boolean(),
      date: z.iso.date().optional().describe("Required when isPerformed is true"),
      method: text(200)
        .optional()
        .describe("Required when isPerformed is true, e.g. residual spray"),
    })
    .optional()
    .describe("Disinsection or sanitary treatment during the flight or the 30 days before"),
});

const declarationObject = z.object({
  flight: flightSchema,
  direction: z
    .enum(["outward", "inward"])
    .describe("outward (leaving the country) or inward (arriving)"),
  flightDate: z.iso
    .date()
    .optional()
    .describe("Date of the flight, YYYY-MM-DD UTC (default flight.flightDate; one is required)"),
  flightNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{2,8}$/, "2-8 letters or digits")
    .transform((value) => value.toUpperCase())
    .optional()
    .describe("Flight number (default flight.aircraftId)"),
  arrivalTimeUtc: z.iso
    .datetime()
    .optional()
    .describe("Arrival time, ISO 8601 UTC (default: off-block time + total EET, marked estimated)"),
  placesInRoute: z.array(locationSchema).max(10).optional().describe("Intermediate stops"),
  operator: z.object({ name: text(100), address: text(300).describe("Full postal address") }),
  crew: z.array(crewMember).min(1).max(30).describe("Every crew member; exactly one PIC"),
  passengers: passengerCounts,
  passengerManifest: z
    .array(
      z.object({ name: text(100), nationality: text(40), passportNumber: text(40).optional() }),
    )
    .max(999)
    .optional()
    .describe("Optional list, one entry per passenger (length = passengers.totalOnBoard)"),
  cargo: z.object({
    nature: text(300).describe("Nature of the cargo; NIL when none"),
    quantity: text(100).optional(),
  }),
  health,
  authorizedAgentName: text(60)
    .optional()
    .describe("Name above the authorized agent's signature line"),
  remarks: text(500).optional(),
});

type Declaration = z.output<typeof declarationObject>;
type Context = z.RefinementCtx;

const issue = (context: Context, path: (string | number)[], message: string) => {
  context.addIssue({ code: "custom", path, message });
};

function checkDate(input: Declaration, context: Context): void {
  if (!input.flightDate && !input.flight.flightDate)
    issue(context, ["flightDate"], "give flightDate or flight.flightDate (YYYY-MM-DD)");
  if (input.flightDate && input.flight.flightDate && input.flightDate !== input.flight.flightDate)
    issue(context, ["flightDate"], "differs from flight.flightDate");
}

function checkPeople(input: Declaration, context: Context): void {
  const pilotsInCommand = input.crew.filter((member) => member.position === "PIC").length;
  if (pilotsInCommand !== 1)
    issue(context, ["crew"], `needs exactly one PIC; found ${String(pilotsInCommand)}`);
  const { totalOnBoard, embarkingHere, throughOnSameFlight, disembarkingHere } = input.passengers;
  const here = input.direction === "outward" ? embarkingHere : disembarkingHere;
  if (here + throughOnSameFlight !== totalOnBoard) {
    const name = input.direction === "outward" ? "embarkingHere" : "disembarkingHere";
    issue(
      context,
      ["passengers"],
      `${input.direction}: ${name} + throughOnSameFlight must equal totalOnBoard`,
    );
  }
  const manifest = input.passengerManifest;
  if (manifest && manifest.length > 0 && manifest.length !== totalOnBoard)
    issue(
      context,
      ["passengerManifest"],
      "has one entry per passenger: its length must equal passengers.totalOnBoard",
    );
}

function checkHealth({ health: declared }: Declaration, context: Context): void {
  if (declared.hasIllnessOnBoard && !declared.illnessDetails)
    issue(context, ["health", "illnessDetails"], "required when hasIllnessOnBoard is true");
  const treatment = declared.disinsection;
  if (treatment?.isPerformed && (!treatment.date || !treatment.method))
    issue(
      context,
      ["health", "disinsection"],
      "date and method are required when isPerformed is true",
    );
}

export const generateGeneralDeclarationInput = declarationObject.superRefine((input, context) => {
  checkDate(input, context);
  checkPeople(input, context);
  checkHealth(input, context);
});

export type GenerateGeneralDeclarationInput = z.output<typeof generateGeneralDeclarationInput>;

export const GENERATE_GENERAL_DECLARATION_EXAMPLE = {
  flight: {
    ...EXAMPLE_FLIGHT,
    departureIcao: "LLHA",
    destinationIcao: "LCPH",
    totalEetMin: 110,
    alternateIcao: "LCLK",
  },
  direction: "outward",
  operator: { name: "Example Aero Club", address: "1 Hangar Road, Haifa Airport, Israel" },
  crew: [
    {
      surname: "Cohen",
      givenNames: "Dana",
      nationality: "ISR",
      position: "PIC",
      licenseNumber: "PPL 12345",
    },
  ],
  passengers: { totalOnBoard: 1, embarkingHere: 1, throughOnSameFlight: 0, disembarkingHere: 0 },
  cargo: { nature: "NIL" },
  health: { hasIllnessOnBoard: false },
} satisfies z.input<typeof generateGeneralDeclarationInput>;
