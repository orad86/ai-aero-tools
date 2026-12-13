import { z } from "zod";

import { identifierSchema } from "../shared/schema";

export const AIRWAY_TYPES = ["jet", "victor", "tango", "rnav", "other"] as const;

export const findEnrouteRouteInput = z.object({
  waypoints: z
    .array(identifierSchema)
    .min(2)
    .max(20)
    .refine((points) => points.every((point, index) => point !== points[index - 1]), {
      error: "The same point twice in a row",
    })
    .describe(
      'Points to route through, in order: airport ICAO codes, fixes, navaids or coordinates (55N020W, 5530N02000W, ARINC 5520N), e.g. ["LCLK", "LGAV"] or ["EGLL", "DOGAL", "54N020W", "53N030W", "KJFK"]. Legs with no airway between them (an ocean) are flown direct',
    ),
  cruiseAltitudeFt: z
    .number()
    .int()
    .min(1000)
    .max(60_000)
    .optional()
    .describe(
      "Cruise altitude, feet: leave out airway segments whose published upper limit is lower",
    ),
  cruiseLevel: z
    .string()
    .trim()
    .regex(/^[FASMfasm]\d{3,4}$/, "F350, A045, S1130 or M0840")
    .optional()
    .describe(
      "Cruise level as the flight plan writes it, instead of cruiseAltitudeFt: F350, or a China metric level such as S1130 (flown at FL371)",
    ),
  airwayTypes: z
    .array(z.enum(AIRWAY_TYPES))
    .min(1)
    .optional()
    .describe(
      "Only these airway types, as the source classified them (segments of unknown type are kept)",
    ),
});

export type FindEnrouteRouteInput = z.output<typeof findEnrouteRouteInput>;
