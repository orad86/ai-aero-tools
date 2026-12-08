// render_route_map: legs, the track, alternates, escaping, validation and the basemap.

import { afterEach, describe, expect, it, vi } from "vitest";

import { renderRouteMapTool } from "../../../src/tools/visualization";

const ROUTE = [
  { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
  { latitude: 32.4, longitude: 34.9, identifier: "BALMA" },
  { latitude: 32.8094, longitude: 35.0431, identifier: "LLHA" },
];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("render_route_map", () => {
  it("returns the SVG, an HTML page and the legs with distances and true courses", async () => {
    const result = await renderRouteMapTool.execute({ routePoints: ROUTE, includeBasemap: false });
    if (!result.success) throw new Error(result.error);
    const { svg, html, legs, totalDistanceNm, basemap } = result.data;
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain(">LLBG<");
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("not for operational navigation");
    expect(legs).toEqual([
      { from: "LLBG", to: "BALMA", distanceNm: 23.3, trueCourseDeg: 2 },
      { from: "BALMA", to: "LLHA", distanceNm: 25.6, trueCourseDeg: 16 },
    ]);
    expect(totalDistanceNm).toBe(48.9);
    expect(basemap).toBeNull();
  });

  it("names unnamed points by position and draws alternates", async () => {
    const result = await renderRouteMapTool.execute({
      routePoints: ROUTE.map(({ latitude, longitude }) => ({ latitude, longitude })),
      alternates: [{ latitude: 32.6656, longitude: 35.1797, identifier: "LLMG" }],
      includeBasemap: false,
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.legs[0]).toMatchObject({ from: "P1", to: "P2" });
    expect(result.data.svg).toContain(">LLMG<");
    expect(result.data.svg).toContain('stroke-dasharray="6 4"');
  });

  it("draws a long leg as a great circle (curved: points north of the straight line)", async () => {
    const result = await renderRouteMapTool.execute({
      routePoints: [
        { latitude: 40.6398, longitude: -73.7789, identifier: "KJFK" },
        { latitude: 51.47, longitude: -0.4543, identifier: "EGLL" },
      ],
      includeBasemap: false,
    });
    if (!result.success) throw new Error(result.error);
    const path = /<path d="(M[^"]+)" stroke="#2563eb"/.exec(result.data.svg)?.[1] ?? "";
    expect(path.split("L").length).toBeGreaterThan(100);
    const ys = [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((match) => Number(match[2]));
    expect(Math.min(...ys)).toBeLessThan(Math.min(ys[0] ?? 0, ys[ys.length - 1] ?? 0) - 20);
  });

  it("escapes identifiers and the title", async () => {
    const result = await renderRouteMapTool.execute({
      routePoints: [{ ...ROUTE[0], identifier: "<b>X" }, ROUTE[2]],
      title: "<script>alert(1)</script>",
      includeBasemap: false,
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.svg).not.toContain("<b>");
    expect(result.data.html).not.toContain("<script>");
    expect(result.data.html).toContain("&lt;script&gt;");
  });

  it("links OpenStreetMap tiles by default and still draws when embedding fails", async () => {
    const linked = await renderRouteMapTool.execute({ routePoints: ROUTE });
    if (!linked.success) throw new Error(linked.error);
    expect(linked.data.svg).toContain("https://tile.openstreetmap.org/");
    vi.stubEnv("AERO_MAP_EMBED_TILES", "true");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const offline = await renderRouteMapTool.execute({ routePoints: ROUTE });
    if (!offline.success) throw new Error(offline.error);
    expect(offline.data.basemap?.failedTileCount).toBe(offline.data.basemap?.tileCount);
    expect(offline.data.notes.join(" ")).toContain("could not be fetched");
  });

  it("rejects one point, a bad latitude and old-style lat/lon", async () => {
    for (const args of [
      { routePoints: [ROUTE[0]] },
      { routePoints: [{ latitude: 95, longitude: 0 }, ROUTE[0]] },
      { route: [{ name: "A", lat: 32, lon: 34 }] },
      { routePoints: ROUTE, widthPx: 50 },
    ]) {
      const result = await renderRouteMapTool.execute(args);
      expect(result.success, JSON.stringify(args)).toBe(false);
    }
  });
});
