// render_vertical_profile: scales, terrain clearance, wind barbs, escaping and validation.

import { describe, expect, it } from "vitest";

import { renderVerticalProfileTool } from "../../../src/tools/visualization";
import { terrainClearance } from "../../../src/tools/visualization/render-vertical-profile/clearance";
import { axisOf, ticksOf } from "../../../src/tools/visualization/render-vertical-profile/scale";
import {
  barbCounts,
  windBarbSvg,
} from "../../../src/tools/visualization/render-vertical-profile/wind-barb";

const PROFILE = [
  { distanceNm: 0, altitudeFt: 135, identifier: "LLBG" },
  { distanceNm: 15, altitudeFt: 6500, identifier: "TOC" },
  { distanceNm: 110, altitudeFt: 6500, identifier: "TOD" },
  { distanceNm: 130, altitudeFt: 300, identifier: "LLER" },
];
const TERRAIN = [
  { distanceNm: 0, elevationFt: 135 },
  { distanceNm: 45, elevationFt: -1380 },
  { distanceNm: 110, elevationFt: 3200 },
  { distanceNm: 130, elevationFt: 300 },
];

const render = (args: Record<string, unknown>) => renderVerticalProfileTool.execute(args);
const tickLabels = (svg: string) =>
  [...svg.matchAll(/text-anchor="end"[^>]*>(-?[\d,]+)</g)].map((match) =>
    Number((match[1] ?? "").replace(/,/g, "")),
  );

describe("render_vertical_profile", () => {
  it("returns the chart, a page, the totals and the least terrain clearance between departure and arrival", async () => {
    const result = await render({ profilePoints: PROFILE, terrain: TERRAIN });
    if (!result.success) throw new Error(result.error);
    expect(result.data.svg.startsWith("<svg")).toBe(true);
    expect(result.data.html).toContain("not for operational navigation");
    expect(result.data.totalDistanceNm).toBe(130);
    expect(result.data.maxAltitudeFt).toBe(6500);
    expect(result.data.terrainClearance).toEqual({ minimumFt: 3300, atDistanceNm: 110 });
  });

  it("scales the altitude axis to everything drawn: below sea level and above the profile", async () => {
    const result = await render({
      profilePoints: PROFILE,
      terrain: TERRAIN,
      weatherZones: [
        {
          startDistanceNm: 80,
          endDistanceNm: 100,
          floorFt: 7000,
          ceilingFt: 12_000,
          kind: "icing",
        },
      ],
    });
    if (!result.success) throw new Error(result.error);
    const ticks = tickLabels(result.data.svg);
    expect(Math.min(...ticks)).toBeLessThanOrEqual(-1380);
    expect(Math.max(...ticks)).toBeGreaterThanOrEqual(12_000);
  });

  it("reports a profile below the terrain, and null clearance without terrain", async () => {
    const low = await render({
      profilePoints: [
        { distanceNm: 0, altitudeFt: 0 },
        { distanceNm: 20, altitudeFt: 1000 },
        { distanceNm: 40, altitudeFt: 0 },
      ],
      terrain: [
        { distanceNm: 0, elevationFt: 0 },
        { distanceNm: 20, elevationFt: 1500 },
        { distanceNm: 40, elevationFt: 0 },
      ],
    });
    if (!low.success) throw new Error(low.error);
    expect(low.data.terrainClearance).toEqual({ minimumFt: -500, atDistanceNm: 20 });
    expect(low.data.notes.join(" ")).toContain("500 ft below the terrain at 20 NM");
    const none = await render({ profilePoints: PROFILE });
    if (!none.success) throw new Error(none.error);
    expect(none.data.terrainClearance).toBeNull();
  });

  it("escapes labels and airspace names", async () => {
    const result = await render({
      profilePoints: [{ ...PROFILE[0], identifier: "<i>" }, PROFILE[3]],
      airspaceZones: [
        { startDistanceNm: 0, endDistanceNm: 10, floorFt: 0, ceilingFt: 4000, name: "<script>" },
      ],
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.svg).not.toMatch(/<i>|<script>/);
  });

  it("rejects a decreasing distance, an inverted band and old-style fields", async () => {
    for (const args of [
      { profilePoints: [PROFILE[1], PROFILE[0]] },
      {
        profilePoints: PROFILE,
        weatherZones: [
          { startDistanceNm: 20, endDistanceNm: 10, floorFt: 0, ceilingFt: 1, kind: "icing" },
        ],
      },
      { route: [{ distance: 0, altitude: 0, identifier: "A" }] },
    ]) {
      expect((await render(args)).success, JSON.stringify(args)).toBe(false);
    }
  });
});

describe("profile helpers", () => {
  it("rounds axes to 1-2-5 steps", () => {
    expect(axisOf(-1380, 7000, 6)).toEqual({ min: -2000, max: 8000, step: 2000 });
    expect(ticksOf({ min: 0, max: 100, step: 20 })).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it("never makes an empty axis, so a flat or zero-length profile still draws", async () => {
    const axis = axisOf(0, 0, 6);
    expect(axis.max).toBeGreaterThan(axis.min);
    const flat = await render({
      profilePoints: [
        { distanceNm: 0, altitudeFt: 0 },
        { distanceNm: 0, altitudeFt: 0 },
      ],
    });
    if (!flat.success) throw new Error(flat.error);
    expect(flat.data.svg).not.toMatch(/NaN|Infinity/);
  });

  it("counts a step in the profile at its lower altitude and a terrain step at its top", () => {
    const profile = [
      { distanceNm: 0, value: 0 },
      { distanceNm: 50, value: 9000 },
      { distanceNm: 50, value: 3000 },
      { distanceNm: 100, value: 0 },
    ];
    const terrain = [
      { distanceNm: 0, value: 0 },
      { distanceNm: 50, value: 2500 },
      { distanceNm: 100, value: 0 },
    ];
    expect(terrainClearance(profile, terrain)).toEqual({ minimumFt: 500, atDistanceNm: 50 });
    const cliff = [
      { distanceNm: 0, value: 0 },
      { distanceNm: 30, value: 0 },
      { distanceNm: 30, value: 4000 },
      { distanceNm: 100, value: 0 },
    ];
    const level = [
      { distanceNm: 0, value: 5000 },
      { distanceNm: 100, value: 5000 },
    ];
    expect(terrainClearance(level, cliff)).toEqual({ minimumFt: 1000, atDistanceNm: 30 });
  });

  it("interpolates clearance between samples, ignoring the endpoints", () => {
    const profile = [
      { distanceNm: 0, value: 0 },
      { distanceNm: 10, value: 2000 },
      { distanceNm: 20, value: 0 },
    ];
    const terrain = [
      { distanceNm: 0, value: 0 },
      { distanceNm: 5, value: 1500 },
      { distanceNm: 20, value: 0 },
    ];
    expect(terrainClearance(profile, terrain)).toEqual({ minimumFt: -500, atDistanceNm: 5 });
  });

  it("counts wind barbs to the WMO convention", () => {
    expect(barbCounts(65)).toEqual({ pennants: 1, fullBarbs: 1, halfBarbs: 1 });
    expect(barbCounts(23)).toEqual({ pennants: 0, fullBarbs: 2, halfBarbs: 1 });
    expect(barbCounts(5)).toEqual({ pennants: 0, fullBarbs: 0, halfBarbs: 1 });
    expect(barbCounts(110)).toEqual({ pennants: 2, fullBarbs: 1, halfBarbs: 0 });
  });

  it("points the shaft toward where the wind blows from, barbs on the clockwise side", () => {
    const west = windBarbSvg({ x: 100, y: 100 }, { directionDeg: 270, speedKt: 10 }, "#000");
    expect(west).toContain('x1="100" y1="100" x2="74" y2="100"'); // shaft 26 px to the west
    const barb = /<line x1="74" y1="100" x2="([\d.]+)" y2="([\d.]+)"/.exec(west);
    expect(Number(barb?.[2])).toBeLessThan(100); // barb drawn upward (north)
    expect(windBarbSvg({ x: 0, y: 0 }, { directionDeg: 90, speedKt: 2 }, "#000")).toContain(
      "<circle",
    );
  });
});
