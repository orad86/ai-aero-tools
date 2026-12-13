import { describe, expect, it } from "vitest";

import { windPositions } from "../../../src/tools/documents/generate-flight-briefing/nav-winds";
import type { RoutePoint } from "../../../src/tools/navigation/shared/route-string";
import { distanceNm } from "../../../src/utils/geodesy";

const point = (identifier: string, latitude: number, longitude: number): RoutePoint => ({
  identifier,
  latitude,
  longitude,
  via: "DCT",
});

describe("briefing wind positions", () => {
  it("keeps the route's own points when they are close together", () => {
    const route = [point("LLBG", 32, 34.9), point("BALMA", 33, 34), point("LCLK", 34.9, 33.6)];
    expect(windPositions(route).map((position) => position.identifier)).toEqual([
      "LLBG",
      "BALMA",
      "LCLK",
    ]);
  });

  it("samples a long oceanic leg about every 150 NM, ends included", () => {
    const route = [point("EGLL", 51.47, -0.46), point("KJFK", 40.64, -73.78)];
    const positions = windPositions(route);
    expect(positions.length).toBeGreaterThan(20); // more than one get_winds_aloft call
    expect(positions[0]).toMatchObject({ latitude: 51.47, longitude: -0.46 });
    expect(positions.at(-1)).toMatchObject({ latitude: 40.64, longitude: -73.78 });
    const spacing = distanceNm(positions[0] ?? route[0]!, positions[1] ?? route[1]!);
    expect(spacing).toBeLessThanOrEqual(150);
    expect(spacing).toBeGreaterThan(130);
  });

  it("caps a very long route at 59 positions", () => {
    const route = [point("AAAA", 0, 0), point("BBBB", 0, 170)];
    expect(windPositions(route)).toHaveLength(59);
  });
});
