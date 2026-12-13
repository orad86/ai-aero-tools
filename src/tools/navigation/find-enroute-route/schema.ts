import { z } from "zod";

import { identifierSchema } from "../shared/schema";

export const AIRWAY_TYPES = ["jet", "victor", "tango", "rnav", "nar", "fra", "other"] as const;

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
  avoidCountries: z
    .array(
      z
        .string()
        .trim()
        .regex(/^[A-Za-z]{2}$/, "an ISO 3166-1 alpha-2 code such as RU")
        .transform((value) => value.toUpperCase()),
    )
    .min(1)
    .max(30)
    .optional()
    .describe(
      'Countries whose airspace the route must stay out of, as ISO 3166-1 alpha-2 codes, e.g. ["RU", "BY"]: their land (Natural Earth, de facto boundaries) plus avoidBufferNm. Not FIRs: a closure can cover a FIR over the sea too. No closure is assumed; look them up in EASA Conflict Zone Information Bulletins and FAA NOTAMs and SFARs',
    ),
  avoidBufferNm: z
    .number()
    .min(0)
    .max(50)
    .default(12)
    .describe(
      "Margin kept around each avoided country, NM; default 12, the territorial sea a state's airspace covers",
    ),
  airwayTypes: z
    .array(z.enum(AIRWAY_TYPES))
    .min(1)
    .optional()
    .describe(
      "Only these airway types, as the source classified them (fra: UK and Irish free-route direct legs; segments of unknown type are kept)",
    ),
});

export type FindEnrouteRouteInput = z.output<typeof findEnrouteRouteInput>;
