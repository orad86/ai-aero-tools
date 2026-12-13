import { beforeAll, describe, expect, it } from "vitest";

import { loadAirwayGraph } from "../../../src/data/loaders";
import { findEnrouteRouteTool } from "../../../src/tools/navigation";
import { avoidanceFor, checkLegs } from "../../../src/tools/navigation/find-enroute-route/avoid";
import { loadCountries } from "../../../src/utils/countries";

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

  it("flies a leg to or from a lat/long point direct, as an oceanic segment", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["45N040W", "40N050W"] });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.isDirectFallback).toBe(false);
    expect(result.data.routeString).toBe("45N040W DCT 40N050W");
  });

  it("falls back to a direct leg, with a note, where no airway is near either end", async () => {
    // Two points in the North Pacific, west of Midway: no airway within 200 nm.
    const result = await findEnrouteRouteTool.execute({ waypoints: ["DEWOP", "EMNAK"] });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.isDirectFallback).toBe(true);
    expect(result.data.routeString).toBe("DEWOP DCT EMNAK");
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
    // Canada's domestic airways are not in the bundled data.
    const result = await findEnrouteRouteTool.execute({ waypoints: ["CYUL", "CYYZ"] });
    expect(result.success).toBe(true);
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
    const result = await findEnrouteRouteTool.execute({
      waypoints: ["PANC", "NIPPI"],
      cruiseLevel: "F350",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.routeString).toMatch(/ R220 NIPPI$/);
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

describe("find_enroute_route: countries", () => {
  it("lists the countries crossed", async () => {
    const result = await findEnrouteRouteTool.execute({ waypoints: ["EGLL", "LLBG"] });
    if (!result.success) throw new Error(result.error);
    const crossed = result.data.countriesCrossed.map((country) => country.code);
    expect(crossed[0]).toBe("GB");
    expect(crossed.at(-1)).toBe("IL");
    expect(result.data.metadata.sources.map((source) => source.dataSource)).toContain(
      "natural_earth_admin0_50m",
    );
  });

  it("routes around avoided countries and says so", async () => {
    const plain = await findEnrouteRouteTool.execute({ waypoints: ["EDDF", "RKSI"] });
    const avoiding = await findEnrouteRouteTool.execute({
      waypoints: ["EDDF", "RKSI"],
      avoidCountries: ["ru", "BY"],
    });
    if (!plain.success) throw new Error(plain.error);
    if (!avoiding.success) throw new Error(avoiding.error);
    expect(plain.data.countriesCrossed.map((country) => country.code)).toContain("RU");
    const crossed = avoiding.data.countriesCrossed.map((country) => country.code);
    expect(crossed).not.toContain("RU");
    expect(crossed).not.toContain("BY");
    expect(avoiding.data.totalDistanceNm).toBeGreaterThan(plain.data.totalDistanceNm);
    expect(avoiding.data.notes.join(" ")).toMatch(/Avoided: Russia \(RU\), Belarus \(BY\).*12 NM/);
    expect(avoiding.data.notes.join(" ")).toMatch(/Conflict Zone Information Bulletins/);
  });

  it("fails when an end lies in an avoided country, or a code is unknown", async () => {
    const inside = await findEnrouteRouteTool.execute({
      waypoints: ["UUEE", "EDDF"],
      avoidCountries: ["RU"],
    });
    expect(inside.success).toBe(false);
    if (!inside.success) expect(inside.error).toMatch(/UUEE lies within the avoided airspace/);
    const unknown = await findEnrouteRouteTool.execute({
      waypoints: ["EDDF", "RKSI"],
      avoidCountries: ["QQ"],
    });
    expect(unknown.success).toBe(false);
    if (!unknown.success) expect(unknown.error).toMatch(/Unknown country code QQ/);
  });

  it("fails rather than fly a direct leg through an avoided country", async () => {
    await loadCountries();
    const avoidance = avoidanceFor(["BY"], 12);
    if (!avoidance) throw new Error("no avoidance");
    const vilnius = { identifier: "EYVI", latitude: 54.64, longitude: 25.29 };
    const kyiv = { identifier: "UKBB", latitude: 50.35, longitude: 30.89 };
    expect(() => checkLegs([{ from: vilnius, to: kyiv, airway: null }], avoidance)).toThrow(
      /stays out of Belarus \(BY\): the direct leg EYVI-UKBB crosses it/,
    );
    const warsaw = { identifier: "EPWA", latitude: 52.17, longitude: 20.97 };
    const gdansk = { identifier: "EPGD", latitude: 54.38, longitude: 18.47 };
    expect(() =>
      checkLegs([{ from: warsaw, to: gdansk, airway: "L999" }], avoidance),
    ).not.toThrow();
  });

  it("rejects a malformed country code and a margin over 50 NM", async () => {
    for (const args of [
      { waypoints: ["EDDF", "RKSI"], avoidCountries: ["RUS"] },
      { waypoints: ["EDDF", "RKSI"], avoidCountries: ["RU"], avoidBufferNm: 80 },
    ]) {
      expect((await findEnrouteRouteTool.execute(args)).success).toBe(false);
    }
  });
});

describe("find_enroute_route: oceanic tracks", () => {
  it("flies consecutive track points direct, without detours through nearby fixes", async () => {
    const result = await findEnrouteRouteTool.execute({
      waypoints: ["KJFK", "NICSO", "48N050W", "50N040W", "52N030W", "54N020W", "DOGAL", "EGLL"],
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.routeString).toContain(
      "NICSO DCT 48N050W DCT 50N040W DCT 52N030W DCT 54N020W DCT DOGAL",
    );
  });
});
