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
      'Points to route through, in order: airport ICAO codes, fixes or navaids, e.g. ["LCLK", "LGAV"] or ["LCLK", "BALMA", "LGAV"]',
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
  airwayTypes: z
    .array(z.enum(AIRWAY_TYPES))
    .min(1)
    .optional()
    .describe(
      "Only these airway types, as the source classified them (segments of unknown type are kept)",
    ),
});

export type FindEnrouteRouteInput = z.output<typeof findEnrouteRouteInput>;
