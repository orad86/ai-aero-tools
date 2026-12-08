// Route string expansion: airways into their fixes, coordinates, skipped tokens, and the airway
// graph's copy of a fix the waypoint database has only elsewhere.

import { describe, expect, it } from "vitest";

import {
  coordinatesPoint,
  expandRouteString,
} from "../../../src/tools/navigation/shared/route-string";
import { resolvePoint } from "../../../src/tools/navigation/shared/resolve-point";
import { distanceNm } from "../../../src/utils/geodesy";

describe("route string", () => {
  it("reads Item 15 coordinates", () => {
    expect(coordinatesPoint("46N078W")).toEqual({ latitude: 46, longitude: -78 });
    expect(coordinatesPoint("4630N07815W")).toEqual({ latitude: 46.5, longitude: -78.25 });
    expect(coordinatesPoint("BALMA")).toBeNull();
  });

  it("expands an airway into its fixes and skips speed/level, DCT and procedures", async () => {
    const route = await expandRouteString("N0450F350 AKORO UL53 BINKI DCT SUVOX1A", {
      departure: "LLBG",
      destination: "LCLK",
    });
    expect(route.points.map((point) => [point.identifier, point.via])).toEqual(
      expect.arrayContaining([
        ["AKORO", "DCT"],
        ["MADEX", "UL53"],
        ["BINKI", "UL53"],
      ]),
    );
    expect(route.points[0]?.identifier).toBe("LLBG");
    expect(route.points.at(-1)?.identifier).toBe("LCLK");
    expect(route.notes).toEqual(["SUVOX1A (SID/STAR) is not in the bundled data: skipped."]);
  }, 60_000);

  it("notes tokens it cannot place and throws on an unknown airport", async () => {
    const route = await expandRouteString("QQQQQ", { departure: "LLBG", destination: "LCLK" });
    expect(route.notes).toEqual(["QQQQQ is not in the bundled data: skipped (flown direct)."]);
    await expect(
      expandRouteString("DCT", { departure: "LLBG", destination: "XQXQ" }),
    ).rejects.toThrow(/not in the bundled airport data/);
  }, 60_000);

  it("prefers the airway graph's copy of a fix when it is nearer the route", async () => {
    const merva = { latitude: 32.78, longitude: 34.54 };
    const divla = await resolvePoint("DIVLA", { near: merva, includeAirwayGraph: true });
    expect(divla?.source).toBe("airway_graph");
    expect(distanceNm(merva, divla ?? merva)).toBeLessThan(60);
    const database = await resolvePoint("DIVLA", { near: merva });
    expect(database?.source).toBe("waypoints");
  }, 60_000);
});
