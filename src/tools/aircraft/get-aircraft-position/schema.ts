import { z } from "zod";

export const getAircraftPositionInput = z
  .object({
    callsign: z
      .string()
      .regex(/^[A-Za-z0-9]{2,8}$/)
      .transform((value) => value.toUpperCase())
      .optional()
      .describe("ATC callsign as transmitted, e.g. ELY5427 or 4XCGA"),
    registration: z
      .string()
      .regex(/^[A-Za-z0-9-]{2,10}$/)
      .transform((value) => value.toUpperCase())
      .optional()
      .describe("Registration (tail number) with its dash, e.g. 4X-EKA or N172SP"),
    icao24: z
      .string()
      .regex(/^[0-9A-Fa-f]{6}$/)
      .transform((value) => value.toLowerCase())
      .optional()
      .describe("ICAO 24-bit address (Mode S hex), e.g. 738a1b"),
  })
  .refine(
    (input) =>
      [input.callsign, input.registration, input.icao24].filter((value) => value !== undefined)
        .length === 1,
    { error: "give exactly one of callsign, registration or icao24", path: ["callsign"] },
  );

export type GetAircraftPositionInput = z.output<typeof getAircraftPositionInput>;
export type QueryKind = "callsign" | "registration" | "icao24";
