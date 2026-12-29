import { z } from "zod";

import { NOTAM_SOURCES, notamFlight } from "../../airspace/get-notams/schema";
import { SOURCE_NAMES } from "../../airspace/get-notams/sources";
import { icaoSchema } from "../../airspace/shared/schema";
import { nauticalMiles, routePoints } from "../../flight-planning/shared/schemas";

const previousNotams = z.object({
  icao: icaoSchema,
  ids: z
    .array(z.string().regex(/^[A-Z0-9]{4} \S{1,20}$/))
    .max(1000)
    .describe('Location and ID, e.g. "LLBG A1234/26"'),
  source: z.enum(SOURCE_NAMES).optional().describe("Source the IDs came from"),
});

export type PreviousNotams = z.output<typeof previousNotams>;

export const getBriefingChangesInput = z.object({
  icaos: z
    .array(icaoSchema)
    .min(1)
    .max(12)
    .describe("Airports to compare, e.g. departure, destination and alternates"),
  sinceUtc: z.iso
    .datetime({ offset: true })
    .describe(
      "Time of the earlier briefing, ISO 8601 UTC, e.g. 2026-12-29T06:00:00Z; at most 30 days ago",
    ),
  firIcaos: z
    .array(icaoSchema)
    .min(1)
    .max(12)
    .optional()
    .describe("FIRs on the route, e.g. LCCC, whose NOTAMs are compared too"),
  routePoints: routePoints
    .optional()
    .describe(
      "Route in order, for SIGMETs along it (at least 2 points). Default: flight.routePoints, else the airports only",
    ),
  sigmetRadiusNm: nauticalMiles(
    "SIGMETs within this distance of the airports and the route count, NM",
    500,
  ).default(100),
  previousNotams: z
    .array(previousNotams)
    .max(24)
    .optional()
    .describe(
      "notamIds from an earlier answer of this tool. Without it NOTAMs are not compared, only their IDs returned",
    ),
  flight: notamFlight
    .optional()
    .describe(
      "Filter new NOTAMs by this flight: those that can't match it move to newDropped with the reason. Default: no filter",
    ),
  preferredSource: z
    .enum(NOTAM_SOURCES)
    .default("auto")
    .describe("NOTAM source to try first, as in get_notams. auto = skylink first"),
  maxResults: z
    .number()
    .int()
    .min(1)
    .max(500)
    .default(50)
    .describe("Most new NOTAMs to return, most relevant first"),
});

export type GetBriefingChangesInput = z.output<typeof getBriefingChangesInput>;
