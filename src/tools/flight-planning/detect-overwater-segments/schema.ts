import { z } from "zod";

import { nauticalMiles, routePoints } from "../shared/schemas";

export const detectOverwaterSegmentsInput = z.object({
  routePoints,
  minWaterDistanceNm: nauticalMiles(
    "Shortest water crossing to report, nautical miles",
    2000,
  ).default(50),
});

export type DetectOverwaterSegmentsInput = z.output<typeof detectOverwaterSegmentsInput>;
