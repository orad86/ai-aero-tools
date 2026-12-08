import { describe, expect, it } from "vitest";

import { findWeatherDeviationTool } from "../../../src/tools/flight-planning/find-weather-deviation";
import {
  distanceNm,
  intermediatePoint,
  trackOffsetsNm,
  type GeoPoint,
} from "../../../src/utils/geodesy";

// A due-north leg of 240 NM along 34° E.
const route = [
  { latitude: 31, longitude: 34, identifier: "SOUTH" },
  { latitude: 35, longitude: 34, identifier: "NORTH" },
];
const storm = {
  latitude: 33,
  longitude: 34,
  radiusNm: 20,
  hazardType: "convection",
  severity: "moderate",
};

async function ok(args: Record<string, unknown>) {
  const result = await findWeatherDeviationTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

/** Closest approach of a polyline to a point, sampled every ~1 NM. */
function closestApproachNm(points: GeoPoint[], center: GeoPoint): number {
  let closest = Infinity;
  points.slice(1).forEach((to, index) => {
    const from = points[index]!;
    const steps = Math.max(1, Math.ceil(distanceNm(from, to)));
    for (let step = 0; step <= steps; step++)
      closest = Math.min(closest, distanceNm(intermediatePoint(from, to, step / steps), center));
  });
  return closest;
}

describe("find_weather_deviation", () => {
  it("routes around a storm on the track and never comes inside radius + clearance", async () => {
    const data = await ok({
      routePoints: route,
      cruiseFlightLevel: 100,
      hazards: [storm],
      groundSpeedKt: 120,
    });
    expect(data.isDeviationRequired).toBe(true);
    expect(data.suggestedRoute.filter((point) => point.isDeviation)).toHaveLength(2);
    expect(data.lateralDeviationNm).toBe(25); // centre on track: 20 + 5
    expect(closestApproachNm(data.suggestedRoute, storm)).toBeGreaterThanOrEqual(24.9);
    expect(data.additionalDistanceNm).toBeGreaterThan(0);
    expect(data.additionalTimeMin).toBe(Math.round((data.additionalDistanceNm / 120) * 60));
  });

  it("deviates away from a hazard off to one side", async () => {
    const east = { ...storm, longitude: 34.2 }; // ~10 NM right of the northbound track
    const data = await ok({ routePoints: route, cruiseFlightLevel: 100, hazards: [east] });
    expect(data.direction).toBe("left");
    expect(data.avoidedHazards[0]?.offsetNm).toBe(15); // 25 − 10
    const detour = data.suggestedRoute.find((point) => point.isDeviation)!;
    expect(trackOffsetsNm(detour, route[0]!, route[1]!).crossTrackNm).toBeLessThan(0);
    expect(closestApproachNm(data.suggestedRoute, east)).toBeGreaterThanOrEqual(24.9);
  });

  it("keeps 20 NM from a severe thunderstorm whatever clearanceNm says", async () => {
    const data = await ok({
      routePoints: route,
      cruiseFlightLevel: 100,
      hazards: [{ ...storm, severity: "severe" }],
      clearanceNm: 5,
    });
    expect(data.lateralDeviationNm).toBe(40);
  });

  it("ignores hazards above or below the cruise level and offers a clear level", async () => {
    const layered = { ...storm, hazardType: "icing", minFlightLevel: 80, maxFlightLevel: 140 };
    const below = await ok({ routePoints: route, cruiseFlightLevel: 60, hazards: [layered] });
    expect(below.isDeviationRequired).toBe(false);
    expect(below.direction).toBe("none");
    const inside = await ok({
      routePoints: route,
      cruiseFlightLevel: 120,
      hazards: [layered],
      minFlightLevel: 50,
      maxFlightLevel: 200,
    });
    expect(inside.altitudeOption?.flightLevel).toBe(150);
  });

  it("reports a hazard that needs more than maxDeviationNm", async () => {
    const data = await ok({
      routePoints: route,
      cruiseFlightLevel: 100,
      hazards: [{ ...storm, radiusNm: 80 }],
      maxDeviationNm: 50,
    });
    expect(data.unavoidableHazards).toEqual([
      {
        hazardType: "convection",
        severity: "moderate",
        requiredDeviationNm: 85,
        reason: "Needs more than 50 NM of lateral deviation",
      },
    ]);
    expect(data.suggestedRoute).toHaveLength(2);
  });

  it("does not offset a leg around a hazard sitting on a turn point", async () => {
    const dogleg = [
      { latitude: 31, longitude: 34, identifier: "SOUTH" },
      { latitude: 33, longitude: 34, identifier: "TURN" },
      { latitude: 33, longitude: 36, identifier: "EAST" },
    ];
    const data = await ok({
      routePoints: dogleg,
      cruiseFlightLevel: 100,
      hazards: [{ ...storm, latitude: 33.1 }],
    });
    expect(data.isDeviationRequired).toBe(true);
    expect(data.avoidedHazards).toEqual([]);
    expect(data.unavoidableHazards[0]?.reason).toContain("route point");
    expect(data.suggestedRoute).toHaveLength(3);
  });

  it("orders two hazards on one leg along the track", async () => {
    const north = { ...storm, latitude: 34.2 };
    const data = await ok({ routePoints: route, cruiseFlightLevel: 100, hazards: [north, storm] });
    const latitudes = data.suggestedRoute.map((point) => point.latitude);
    expect([...latitudes].sort((first, second) => first - second)).toEqual(latitudes);
  });

  it("rejects an inverted level band and a zero radius", async () => {
    const result = await findWeatherDeviationTool.execute({
      routePoints: route,
      cruiseFlightLevel: 100,
      hazards: [{ ...storm, radiusNm: 0, minFlightLevel: 200, maxFlightLevel: 100 }],
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("radiusNm");
    expect(result.error).toContain("minFlightLevel must not be above maxFlightLevel");
  });
});
