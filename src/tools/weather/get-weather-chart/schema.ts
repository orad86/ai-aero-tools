import { z } from "zod";

import { identifier, latitude, longitude } from "../../flight-planning/shared/schemas";
import { SIGWX_AREA_DESCRIPTION, SIGWX_AREA_OPTIONS } from "../shared/sigwx-charts";
import { AWC_WIND_AREAS } from "../shared/wind-chart-areas";

export const chartPoint = z.object({ latitude, longitude, identifier: identifier.optional() });

export const getWeatherChartInput = z
  .object({
    chart: z
      .enum(["sigwx", "winds_aloft"])
      .describe(
        "sigwx = significant weather (FL100-450); winds_aloft = wind/temperature at levels",
      ),
    routePoints: z
      .array(chartPoint)
      .max(50)
      .optional()
      .describe(
        "Route or area of interest, in order (up to 50 points). Picks the wind chart that shows every point",
      ),
    area: z
      .enum(AWC_WIND_AREAS)
      .optional()
      .describe(
        "winds_aloft only: NOAA AWC WAFS area instead of choosing from routePoints (c = Europe-Africa and the Middle East; h = North Atlantic; a = Americas; d, g = Asia)",
      ),
    flightLevels: z
      .array(z.number().int().min(10).max(630))
      .min(1)
      .max(3)
      .optional()
      .describe(
        "winds_aloft only, required: 1-3 flight levels, e.g. [100, 340]; each uses the nearest published chart level",
      ),
    chartArea: z
      .enum(SIGWX_AREA_OPTIONS)
      .default("eur")
      .describe(`sigwx only. ${SIGWX_AREA_DESCRIPTION}`),
    validTimeUtc: z.iso
      .datetime({ offset: true })
      .optional()
      .describe(
        "Time of interest, ISO-8601 UTC (default: the current time); picks the chart valid nearest it",
      ),
    includeImage: z
      .boolean()
      .default(true)
      .describe(
        "Return the chart images (default true). false returns URLs and metadata only, for clients that cannot show images",
      ),
  })
  .refine((input) => input.chart !== "winds_aloft" || input.flightLevels !== undefined, {
    error: "winds_aloft needs flightLevels, e.g. [100] or [100, 340]",
    path: ["flightLevels"],
  })
  .refine(
    (input) =>
      input.chart !== "winds_aloft" ||
      input.area !== undefined ||
      (input.routePoints ?? []).length > 0,
    {
      error:
        'winds_aloft needs routePoints or area (e.g. area: "c" for Europe and the Middle East)',
      path: ["routePoints"],
    },
  );

export type GetWeatherChartInput = z.output<typeof getWeatherChartInput>;
export type ChartPoint = z.output<typeof chartPoint>;
