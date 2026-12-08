import { z } from "zod";

import { identifierSchema, latitudeSchema, longitudeSchema } from "../shared/schema";
import { WAYPOINT_REGIONS } from "../shared/waypoint-index";

export const getNavaidInput = z
  .object({
    identifier: identifierSchema.describe("Navaid identifier, 2-3 letters, e.g. BGN, LCA, KEA"),
    kind: z
      .enum(["ndb", "vhf_navaid"])
      .optional()
      .describe(
        "Only NDBs, or only VHF navaids (VOR, VOR/DME, DME, TACAN: the database does not tell them apart)",
      ),
    region: z
      .enum(WAYPOINT_REGIONS)
      .optional()
      .describe("Only navaids the database files under this region"),
    latitude: latitudeSchema
      .optional()
      .describe("Decimal degrees: rank same-named navaids by distance from here"),
    longitude: longitudeSchema.optional().describe("Decimal degrees; goes with latitude"),
  })
  .refine((input) => (input.latitude === undefined) === (input.longitude === undefined), {
    error: "Give latitude and longitude together",
    path: ["longitude"],
  });

export type GetNavaidInput = z.output<typeof getNavaidInput>;
