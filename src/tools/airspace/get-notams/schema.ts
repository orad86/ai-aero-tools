import { z } from "zod";

import { feet, nauticalMiles, routePoints } from "../../flight-planning/shared/schemas";
import { icaoSchema } from "../shared/schema";

export const NOTAM_SOURCES = ["auto", "skylink", "notamify"] as const;
export const NOTAM_CATEGORIES = ["critical", "operational", "informational"] as const;

const HOUR_MS = 3_600_000;
const MAX_FLIGHT_HOURS = 48;

const utcTime = (description: string) =>
  z.iso.datetime({ offset: true }).describe(`${description}, ISO 8601 UTC`);

/** The flight to filter by. The margins are this tool's own, not a published rule. */
export const notamFlight = z
  .object({
    airportIcaos: z
      .array(icaoSchema)
      .min(1)
      .max(12)
      .describe(
        "Departure, destination and alternates; their own NOTAMs are filtered on time only",
      ),
    routePoints,
    departureTimeUtc: utcTime("Departure time, e.g. 2026-12-30T05:00:00Z"),
    arrivalTimeUtc: utcTime("Arrival time at the destination, e.g. 2026-12-30T07:10:00Z"),
    cruiseAltitudeFt: feet("Planned cruise altitude, feet, e.g. 36000", 0),
    corridorNm: nauticalMiles("Distance either side of the route that counts, NM", 500).default(25),
    verticalMarginFt: feet("Margin above and below the cruise altitude, feet", 0).default(2000),
    timeMarginMin: z
      .number()
      .min(0)
      .max(1440)
      .default(60)
      .describe("Margin before and after each passing time, minutes"),
    terminalRadiusNm: nauticalMiles(
      "Around the airports, every level from the ground to cruise counts within this radius, NM",
      500,
    ).default(150),
  })
  .refine((flight) => Date.parse(flight.arrivalTimeUtc) > Date.parse(flight.departureTimeUtc), {
    error: "arrivalTimeUtc must be after departureTimeUtc",
    path: ["arrivalTimeUtc"],
  })
  .refine(
    (flight) =>
      Date.parse(flight.arrivalTimeUtc) - Date.parse(flight.departureTimeUtc) <=
      MAX_FLIGHT_HOURS * HOUR_MS,
    {
      error: `arrivalTimeUtc must be within ${String(MAX_FLIGHT_HOURS)} hours of departureTimeUtc`,
      path: ["arrivalTimeUtc"],
    },
  );

export type NotamFlightInput = z.output<typeof notamFlight>;

export const getNotamsInput = z.object({
  icao: icaoSchema.describe(
    "ICAO location: an airport (e.g. LLBG, KJFK) or an FIR/UIR (e.g. LLLL, EHAA, EDUU)",
  ),
  preferredSource: z
    .enum(NOTAM_SOURCES)
    .default("auto")
    .describe(
      "Source to try first when both have a key; the other is tried if it fails. auto = skylink first. A source without its key is skipped",
    ),
  flight: notamFlight
    .optional()
    .describe(
      "Filter by this flight: NOTAMs whose time, position or level can't match it move to dropped[] with the reason; the rest come most relevant first. Default: no filter",
    ),
  categories: z
    .array(z.enum(NOTAM_CATEGORIES))
    .min(1)
    .max(3)
    .optional()
    .describe(
      "Keep only these categories (from the ICAO NOTAM code): critical = runway, aerodrome, ILS or navaid out of use; informational = checklists; operational = the rest. Default: all",
    ),
  maxResults: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe(
      "Most NOTAMs to return, critical first, then operational, then informational, each by start time; with flight, most relevant first. Default: all",
    ),
  compact: z
    .boolean()
    .default(false)
    .describe(
      "Omit geo and cut text to its first 200 characters, for busy airports and FIRs. Not for render_notam_map, which needs geo",
    ),
});

export type GetNotamsInput = z.output<typeof getNotamsInput>;
