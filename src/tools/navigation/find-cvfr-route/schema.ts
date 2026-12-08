import { z } from "zod";

import { identifierSchema } from "../shared/schema";

export const findCvfrRouteInput = z.object({
  waypoints: z
    .array(identifierSchema)
    .min(2)
    .max(20)
    .refine((points) => points.every((point, index) => point !== points[index - 1]), {
      error: "The same point twice in a row",
    })
    .describe(
      'Points inside the Israeli FIR (LLLL), in order: airport ICAO codes or CVFR reporting points, e.g. ["LLHZ", "LLHA"] or ["LLHZ", "TAVOR", "LLIB"]',
    ),
});

export type FindCvfrRouteInput = z.output<typeof findCvfrRouteInput>;
