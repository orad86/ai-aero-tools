import { z } from "zod";

import {
  degrees,
  flightLevel,
  knots,
  nauticalMiles,
  poundsPerHour,
  positiveKnots,
} from "../shared/schemas";

export const cruiseLevel = z.object({
  flightLevel: flightLevel("Flight level, e.g. 90 for FL090"),
  windDirectionDeg: degrees("Wind direction (from) at this level, degrees true"),
  windSpeedKt: knots("Wind speed at this level, knots", 300),
  tasKt: positiveKnots("True airspeed at this level, knots (defaults to tasKt)").optional(),
  fuelFlowPph: poundsPerHour("Cruise fuel flow at this level, pounds per hour").optional(),
});

export type CruiseLevel = z.infer<typeof cruiseLevel>;

export const calculateOptimalAltitudeInput = z.object({
  trueCourseDeg: degrees("True course, degrees"),
  tasKt: positiveKnots("Cruise true airspeed, knots, for levels that give none"),
  levels: z
    .array(cruiseLevel)
    .min(1)
    .max(60)
    .describe("Candidate cruise levels with their winds aloft"),
  routeDistanceNm: nauticalMiles(
    "Route distance, nautical miles (adds trip time and fuel)",
  ).optional(),
});

export type CalculateOptimalAltitudeInput = z.output<typeof calculateOptimalAltitudeInput>;
