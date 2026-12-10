import { z } from "zod";

import { identifier, latitude, longitude } from "../../flight-planning/shared/schemas";

export const analyzeSigwxChartsInput = z.object({
  routePoints: z
    .array(z.object({ latitude, longitude, identifier: identifier.optional() }))
    .min(1)
    .max(50)
    .describe("Route or area of interest, in order (1-50 points)"),
  chartArea: z
    .enum(["eur", "middle_east"])
    .default("eur")
    .describe(
      "SIGWX chart: eur = ICAO area EUR (FL100-450; NOAA AWC, then WAFC London via en.vedur.is); middle_east = NOAA AWC Middle East mid-level",
    ),
  validTimeUtc: z.iso
    .datetime({ offset: true })
    .optional()
    .describe(
      "Time of interest, ISO-8601 UTC (default: the current time); picks the en.vedur.is EUR slot when the AWC chart is unavailable. Compare it with reading.validTime",
    ),
  includeImage: z
    .boolean()
    .default(true)
    .describe(
      "Return the chart image (default true). false returns its URL and metadata only, for clients that cannot show images",
    ),
  sigmetRadiusNm: z
    .number()
    .min(0)
    .max(200)
    .default(50)
    .describe(
      "Include SIGMETs whose area comes within this distance of a route point, nautical miles (default 50)",
    ),
});

export type AnalyzeSigwxChartsInput = z.output<typeof analyzeSigwxChartsInput>;
