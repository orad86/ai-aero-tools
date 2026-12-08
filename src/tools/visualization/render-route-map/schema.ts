import { z } from "zod";

import { routePoint, routePoints } from "../../flight-planning/shared/schemas";
import { heightPx, includeBasemap, title, widthPx } from "../shared/schema";

export const renderRouteMapInput = z.object({
  routePoints: routePoints.max(200),
  alternates: z
    .array(routePoint)
    .min(1)
    .max(5)
    .optional()
    .describe("Alternate airports, drawn with a dashed line from the destination"),
  title: title("Route Map"),
  widthPx: widthPx(800),
  heightPx: heightPx(600),
  includeBasemap,
});

export type RenderRouteMapInput = z.output<typeof renderRouteMapInput>;
