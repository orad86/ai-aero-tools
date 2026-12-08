// render_notam_map: sorting, categories, colours, the table, escaping and validation.

import { describe, expect, it } from "vitest";

import { renderNotamMapTool } from "../../../src/tools/visualization";

const RUNWAY_CLOSED = {
  id: "A1/26",
  location: "LLBG",
  qcode: "QMRLC",
  startUtc: "2026-12-08T06:00:00Z",
  endUtc: "2026-12-08T14:00:00Z",
  text: "E) RWY 12/30 CLSD",
  summary: null,
  geo: { center: { lat: 32.0114, lon: 34.8867 }, radiusNm: 5 },
};
const AREA = {
  id: "A2/26",
  location: "LLLL",
  qcode: "QRTCA",
  text: "E) TEMPO RESTRICTED AREA",
  summary: "Restricted area for drone tests",
  geo: {
    center: { lat: 31.6, lon: 34.6 },
    radiusNm: 10,
    polygon: [
      { lat: 31.5, lon: 34.5 },
      { lat: 31.7, lon: 34.5 },
      { lat: 31.7, lon: 34.75 },
    ],
    altBounds: {
      lower: { value: 0, unit: "FT", ref: "SFC" },
      upper: { value: 50, unit: "FL", ref: "AMSL" },
    },
  },
};
const FIR_WIDE = {
  id: "A3/26",
  location: "LLLL",
  qcode: "QKKKK",
  text: "E) CHECKLIST",
  geo: { center: { lat: 31.5, lon: 34.9 }, radiusNm: 999 },
};
const NO_GEO = { id: "A4/26", location: "LLBG", qcode: null, text: "E) BIRD ACTIVITY", geo: null };

const render = (args: Record<string, unknown>) =>
  renderNotamMapTool.execute({ includeBasemap: false, ...args });

describe("render_notam_map", () => {
  it("draws NOTAMs with geometry, lists FIR-wide and unmapped ones, and counts by category", async () => {
    const result = await render({ notams: [RUNWAY_CLOSED, AREA, FIR_WIDE, NO_GEO] });
    if (!result.success) throw new Error(result.error);
    expect(result.data).toMatchObject({
      mappedCount: 2,
      firWideCount: 1,
      withoutGeometryCount: 1,
      byCategory: { critical: 1, operational: 1, informational: 0 },
      basemap: null,
    });
    expect(result.data.svg).toContain("<polygon");
    expect(result.data.svg).toContain("#dc2626"); // runway closed: critical red
    expect(result.data.html).toContain("FL50");
    expect(result.data.html).toContain(">FIR<");
    expect(result.data.html).toContain("Restricted area for drone tests");
    expect(result.data.notes.join(" ")).toContain("FIR-wide");
  });

  it("draws FIR-wide NOTAMs when asked, and colours by location", async () => {
    const result = await render({
      notams: [RUNWAY_CLOSED, FIR_WIDE],
      includeFirWide: true,
      colorBy: "location",
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.mappedCount).toBe(2);
    expect(result.data.svg).toContain(">LLBG (1)<");
    expect(result.data.svg).toContain(">LLLL (1)<");
  });

  it("draws NOTAMs on both sides of the antimeridian side by side", async () => {
    const east = {
      ...RUNWAY_CLOSED,
      id: "A5/26",
      geo: { center: { lat: -17.7, lon: 179.9 }, radiusNm: 5 },
    };
    const west = {
      ...RUNWAY_CLOSED,
      id: "A6/26",
      geo: { center: { lat: -17.7, lon: -179.9 }, radiusNm: 5 },
    };
    const response = await render({ notams: [east, west] });
    if (!response.success) throw new Error(response.error);
    const markers = [
      ...response.data.svg.matchAll(/<circle cx="([-\d.]+)" cy="[-\d.]+" r="5"/g),
    ].map((match) => Number(match[1]));
    expect(markers).toHaveLength(2);
    expect(Math.abs((markers[0] ?? 0) - (markers[1] ?? 0))).toBeLessThan(200);
  });

  it("fans out the badges of NOTAMs that share a point, so every number shows", async () => {
    const notams = [1, 2, 3].map((index) => ({
      ...RUNWAY_CLOSED,
      id: `A${String(index + 20)}/26`,
    }));
    const response = await render({ notams });
    if (!response.success) throw new Error(response.error);
    const badges = [
      ...response.data.svg.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="9"/g),
    ].map((match) => `${match[1] ?? ""},${match[2] ?? ""}`);
    expect(new Set(badges).size).toBe(3);
  });

  it("lists legend groups past the eighth as a count", async () => {
    const notams = Array.from({ length: 10 }, (_, index) => ({
      ...RUNWAY_CLOSED,
      id: `A${String(index + 10)}/26`,
      location: `LL${String.fromCharCode(65 + index)}A`,
    }));
    const response = await render({ notams, colorBy: "location" });
    if (!response.success) throw new Error(response.error);
    expect(response.data.svg).toContain("+2 more");
  });

  it("returns a page without a map when no NOTAM has geometry", async () => {
    const result = await render({ notams: [NO_GEO] });
    if (!result.success) throw new Error(result.error);
    expect(result.data.svg).toBe("");
    expect(result.data.html).toContain("BIRD ACTIVITY");
    expect(result.data.notes.join(" ")).toContain("No NOTAM has geometry");
  });

  it("escapes NOTAM text in the table", async () => {
    const result = await render({
      notams: [{ ...RUNWAY_CLOSED, text: "<img src=x onerror=alert(1)>" }],
    });
    if (!result.success) throw new Error(result.error);
    expect(result.data.html).not.toContain("<img");
    expect(result.data.html).toContain("&lt;img");
  });

  it("rejects an empty list, a bad geometry and an old colorBy", async () => {
    for (const args of [
      { notams: [] },
      { notams: [{ ...RUNWAY_CLOSED, geo: { center: { lat: 95, lon: 0 }, radiusNm: 5 } }] },
      { notams: [RUNWAY_CLOSED], colorBy: "severity" },
    ]) {
      expect((await render(args)).success, JSON.stringify(args)).toBe(false);
    }
  });
});
