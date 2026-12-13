import { z } from "zod";

import { WAYPOINT_REGIONS } from "../shared/waypoint-index";
import {
  identifierSchema,
  latitudeSchema,
  longitudeSchema,
  maxResultsSchema,
} from "../shared/schema";

export const WAYPOINT_KINDS = ["airport", "fix", "ndb", "vhf_navaid", "cvfr"] as const;

export const getWaypointInput = z
  .object({
    identifier: identifierSchema
      .optional()
      .describe(
        "Identifier to look up, e.g. BALMA (fix), BGN (navaid), LLBG (airport), EVLYM (Israeli CVFR point with includeCvfr), or coordinates: 55N020W, 5530N02000W (ICAO) or 5520N (ARINC 424)",
      ),
    latitude: latitudeSchema
      .optional()
      .describe(
        "Decimal degrees. Without identifier: centre of a radius search. With identifier: ranks same-named points by distance",
      ),
    longitude: longitudeSchema.optional().describe("Decimal degrees; goes with latitude"),
    radiusNm: z
      .number()
      .min(1)
      .max(100)
      .default(25)
      .describe("Radius search only: nautical miles (1-100, default 25)"),
    maxResults: maxResultsSchema
      .default(10)
      .describe("Radius search only: most points returned, nearest first (1-50, default 10)"),
    kind: z.enum(WAYPOINT_KINDS).optional().describe("Only points of this kind"),
    region: z
      .enum(WAYPOINT_REGIONS)
      .optional()
      .describe("Only points the database files under this region"),
    includeCvfr: z
      .boolean()
      .default(false)
      .describe("Also search the Israeli CVFR (domestic VFR) reporting points (default false)"),
  })
  .refine((input) => (input.latitude === undefined) === (input.longitude === undefined), {
    error: "Give latitude and longitude together",
    path: ["longitude"],
  })
  .refine((input) => input.identifier !== undefined || input.latitude !== undefined, {
    error: "Give an identifier, or latitude and longitude for a radius search",
    path: ["identifier"],
  });

export type GetWaypointInput = z.output<typeof getWaypointInput>;
