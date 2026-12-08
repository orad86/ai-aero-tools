import { z } from "zod";

import { degrees, feet, knots, nauticalMiles } from "../../flight-planning/shared/schemas";
import { heightPx, title, widthPx } from "../shared/schema";

const distance = (description: string) => nauticalMiles(description);

const profilePoint = z.object({
  distanceNm: distance("Distance from the start of the route, nautical miles"),
  altitudeFt: feet("Planned altitude there, feet MSL"),
  identifier: z.string().trim().min(1).max(12).optional().describe("Label, e.g. TOC or BALMA"),
});

const terrainPoint = z.object({
  distanceNm: distance("Distance from the start, nautical miles"),
  elevationFt: feet("Terrain or obstacle elevation, feet MSL", -1500, 30_000),
});

const wind = z.object({
  distanceNm: distance("Distance from the start, nautical miles"),
  altitudeFt: feet("Altitude of the wind, feet MSL"),
  directionDeg: degrees("Direction the wind blows from, degrees true"),
  speedKt: knots("Wind speed, knots", 400),
});

const band = {
  startDistanceNm: distance("Where it starts, nautical miles from the start"),
  endDistanceNm: distance("Where it ends, nautical miles from the start"),
  floorFt: feet("Bottom, feet MSL"),
  ceilingFt: feet("Top, feet MSL"),
};

const isOrdered = (zone: {
  startDistanceNm: number;
  endDistanceNm: number;
  floorFt: number;
  ceilingFt: number;
}) => zone.startDistanceNm <= zone.endDistanceNm && zone.floorFt <= zone.ceilingFt;
const ORDER_ERROR = "startDistanceNm ≤ endDistanceNm and floorFt ≤ ceilingFt";

export const renderVerticalProfileInput = z.object({
  profilePoints: z
    .array(profilePoint)
    .min(2)
    .max(500)
    .refine(
      (points) =>
        points.every(
          (point, index) => index === 0 || point.distanceNm >= (points[index - 1]?.distanceNm ?? 0),
        ),
      { error: "distanceNm must not decrease along the route" },
    )
    .describe("The planned profile, in order of distance (at least 2 points)"),
  terrain: z
    .array(terrainPoint)
    .min(2)
    .max(5000)
    .optional()
    .describe("Terrain elevations along the route, e.g. sampled from a terrain source"),
  winds: z.array(wind).max(100).optional().describe("Winds to draw as barbs"),
  weatherZones: z
    .array(
      z
        .object({ ...band, kind: z.enum(["clouds", "icing", "turbulence", "convection"]) })
        .refine(isOrdered, { error: ORDER_ERROR }),
    )
    .max(50)
    .optional()
    .describe("Weather bands along the route"),
  airspaceZones: z
    .array(
      z
        .object({ ...band, name: z.string().trim().min(1).max(40).describe("e.g. LLBG CTR") })
        .refine(isOrdered, { error: ORDER_ERROR }),
    )
    .max(50)
    .optional()
    .describe("Airspace blocks along the route"),
  title: title("Vertical Profile"),
  widthPx: widthPx(900),
  heightPx: heightPx(500),
});

export type RenderVerticalProfileInput = z.output<typeof renderVerticalProfileInput>;
