import { z } from "zod";

import { identifier, latitude, longitude } from "../../flight-planning/shared/schemas";

export const windsAloftPoint = z.object({ latitude, longitude, identifier: identifier.optional() });

export const getWindsAloftInput = z.object({
  points: z
    .array(windsAloftPoint)
    .min(1)
    .max(20)
    .describe("Positions to forecast, e.g. the route's waypoints (1-20)"),
  flightLevel: z
    .number()
    .int()
    .min(10)
    .max(530)
    .describe("Flight level (pressure altitude in hundreds of feet), e.g. 340 for FL340 (10-530)"),
  timeUtc: z.iso
    .datetime({ offset: true })
    .optional()
    .describe(
      "Forecast time, ISO-8601 UTC (e.g. 2026-12-08T12:00:00Z); default now. Rounded to the hour.",
    ),
});

export type GetWindsAloftInput = z.output<typeof getWindsAloftInput>;
export type WindsAloftPoint = z.output<typeof windsAloftPoint>;
