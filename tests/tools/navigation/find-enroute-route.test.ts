import { beforeAll, describe, expect, it } from "vitest";

import { loadAirwayGraph } from "../../../src/data/loaders";
import { findEnrouteRouteTool } from "../../../src/tools/navigation";

beforeAll(() => loadAirwayGraph(), 60_000);

describe("find_enroute_route", () => {
  it("routes airport to airport over airways, joined by direct legs", async () => {
    const result = await findEnrouteRouteTool.execute({
      waypoints: ["LCLK", "LGAV"],
      cruiseAltitudeFt: 35_000,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const { legs, routeString, totalDistanceNm, waypoints } = result.data;
    expect(result.data.isDirectFallback).toBe(false);
    expect(legs[0]).toMatchObject({ from: "LCLK", via: "DCT" });
    expect(legs.at(-1)).toMatchObject({ to: "LGAV", via: "DCT" });
    expect(routeString).toMatch(/^LCLK DCT \w+ .* DCT LGAV$/);
    expect(waypoints).toHaveLength(legs.length + 1);
    expect(totalDistanceNm).toBeCloseTo(
      legs.reduce((sum, leg) => sum + leg.distanceNm, 0),
      0,
    );
    // The great-circle distance LCLK-LGAV is about 520 nm; an airway route is never shorter.
    expect(totalDistanceNm).toBeGreaterThan(500);
    for (const leg of legs) {
      expect(leg.trueCourseDeg).toBeGreaterThanOrEqual(1);
      expect(leg.trueCourseDeg).toBeLessThanOrEqual(360);
      expect(leg.magneticCourseDeg).not.toBeNull();
    }
  });

  it("chains several points in order", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["LCLK", "BALMA", "LLBG"] });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.waypoints.map((point) => point.identifier)).toContain("BALMA");
  });

  it("falls back to a direct leg, with a note, where no airway is near either end", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["45N040W", "40N050W"] });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.isDirectFallback).toBe(true);
    expect(result.data.routeString).toBe("45N040W DCT 40N050W");
    expect(result.data.notes.join(" ")).toMatch(/flown direct \(DCT\): No airway fix/);
  });

  it("routes US airport pairs on airways instead of direct", async () => {
    for (const waypoints of [
      ["KJFK", "KORD"],
      ["KBOS", "KIAD"],
      ["CYQX", "CYUL"],
    ]) {
      const result = await findEnrouteRouteTool.execute({ waypoints });
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.data.isDirectFallback, waypoints.join("-")).toBe(false);
      expect(result.data.legs.some((leg) => leg.via !== "DCT")).toBe(true);
    }
  });

  it("notes when an airway route is much longer than the great circle", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["KBOS", "KIAD"] });
    if (result.success)
      expect(result.data.notes.join(" ")).toMatch(/% longer than the great circle/);
  });

  it("crosses an ocean on airways to the coast, direct across, airways after", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["EGLL", "KJFK"] });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const { legs, notes, isDirectFallback } = result.data;
    expect(isDirectFallback).toBe(true);
    expect(notes.join(" ")).toMatch(/No airway connects EGLL and KJFK .* is flown direct/);
    const longest = legs.reduce((best, leg) => (leg.distanceNm > best.distanceNm ? leg : best));
    expect(longest.via).toBe("DCT");
    expect(legs.filter((leg) => leg.via !== "DCT").length).toBeGreaterThan(5);
  });

  it("routes through NAT track points given by name and as coordinates", async () => {
    const waypoints = ["EGLL", "DOGAL", "54N020W", "5430N", "53N040W", "PORTI", "KJFK"];
    const result = await findEnrouteRouteTool.execute({ waypoints });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const names = result.data.waypoints.map((point) => point.identifier);
    for (const point of ["DOGAL", "54N020W", "5430N", "53N040W", "PORTI"])
      expect(names).toContain(point);
    expect(result.data.routeString).toMatch(/DOGAL DCT 54N020W DCT 5430N DCT 53N040W DCT PORTI/);
  });

  it("uses the NOPAC routes across the North Pacific", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["PANC", "RJAA"] });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.routeString).toMatch(/ R220 /);
  });

  it("takes a China metric cruise level", async () => {
    const result = await findEnrouteRouteTool.execute({
      waypoints: ["VHHH", "ZBAA"],
      cruiseLevel: "S1130",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.isDirectFallback).toBe(false);
  });

  it("fails clearly for an unknown point", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["LCLK", "QQQQQ"] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/Unknown point QQQQQ/);
  });

  it("rejects one point, the same point twice in a row, and an unknown airway type", async () => {
    expect((await findEnrouteRouteTool.execute({ waypoints: ["LCLK"] })).success).toBe(false);
    expect((await findEnrouteRouteTool.execute({ waypoints: ["LCLK", "LCLK"] })).success).toBe(
      false,
    );
    expect(
      (await findEnrouteRouteTool.execute({ waypoints: ["LCLK", "LGAV"], airwayTypes: ["magic"] }))
        .success,
    ).toBe(false);
  });
});
