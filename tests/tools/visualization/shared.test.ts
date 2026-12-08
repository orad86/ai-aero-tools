// Shared map pieces: the Mercator view, longitude unwrapping and the basemap tiles.

import { afterEach, describe, expect, it, vi } from "vitest";

import { renderBasemap } from "../../../src/tools/visualization/shared/basemap";
import {
  fitView,
  nmToPx,
  project,
  unwrapLongitudes,
} from "../../../src/tools/visualization/shared/view";

const SIZE = { widthPx: 800, heightPx: 600, paddingPx: 40 };
const LLBG = { latitude: 32.0114, longitude: 34.8867 };
const LLHA = { latitude: 32.8094, longitude: 35.0431 };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("map view", () => {
  it("fits every point inside the map area, centred", () => {
    const view = fitView([LLBG, LLHA], SIZE);
    for (const point of [LLBG, LLHA]) {
      const { x, y } = project(view, point);
      expect(x).toBeGreaterThan(SIZE.paddingPx);
      expect(x).toBeLessThan(SIZE.widthPx - SIZE.paddingPx);
      expect(y).toBeGreaterThan(SIZE.paddingPx);
      expect(y).toBeLessThan(SIZE.heightPx - SIZE.paddingPx);
    }
    const middle = project(view, {
      latitude: (LLBG.latitude + LLHA.latitude) / 2,
      longitude: (LLBG.longitude + LLHA.longitude) / 2,
    });
    expect(middle.x).toBeCloseTo(SIZE.widthPx / 2, -1);
    expect(view.scale).toBeGreaterThanOrEqual(1);
    expect(view.scale).toBeLessThanOrEqual(2);
  });

  it("handles a single point and points on one parallel (no division by zero)", () => {
    for (const points of [[LLBG], [LLBG, { latitude: LLBG.latitude, longitude: 35.5 }]]) {
      const view = fitView(points, SIZE);
      const { x, y } = project(view, LLBG);
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    }
  });

  it("scales a distance with Mercator stretch: 10 NM is taller at 60°N than at the equator", () => {
    const view = fitView(
      [
        { latitude: 0, longitude: 0 },
        { latitude: 60, longitude: 10 },
      ],
      SIZE,
    );
    expect(nmToPx(view, { latitude: 60, longitude: 5 }, 10)).toBeGreaterThan(
      1.9 * nmToPx(view, { latitude: 0, longitude: 5 }, 10),
    );
  });

  it("unwraps longitudes across the antimeridian", () => {
    const points = unwrapLongitudes([
      { latitude: 21, longitude: -158 },
      { latitude: -18, longitude: 177 },
      { latitude: -37, longitude: 175 },
    ]);
    expect(points.map((point) => point.longitude)).toEqual([-158, -183, -185]);
  });
});

describe("basemap", () => {
  const view = fitView([LLBG, LLHA], SIZE);

  it("links tiles by URL, wraps them in the map clip and credits OpenStreetMap", async () => {
    const basemap = await renderBasemap(view, {
      tileUrl: "/api/tiles",
      fetchUrl: "https://tiles.example.com",
      embedTiles: false,
    });
    expect(basemap.tileCount).toBeGreaterThan(0);
    expect(basemap.svg).toContain(`href="/api/tiles/${String(view.zoom)}/`);
    expect(basemap.svg).toContain('clip-path="url(#map-area)"');
    expect(basemap.svg).toContain("© OpenStreetMap contributors");
    expect(basemap.isEmbedded).toBe(false);
  });

  it("embeds fetched tiles, retries a failed one once, and counts tiles that still fail", async () => {
    const png = new Uint8Array([137, 80, 78, 71]);
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        return calls === 1
          ? new Response("busy", { status: 503 })
          : new Response(png, { headers: { "Content-Type": "image/png" } });
      }),
    );
    const embedded = await renderBasemap(view, {
      tileUrl: "x",
      fetchUrl: "https://tiles.example.com",
      embedTiles: true,
    });
    expect(embedded.failedTileCount).toBe(0);
    expect(embedded.svg).toContain("data:image/png;base64,iVBORw==");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const offline = await renderBasemap(view, {
      tileUrl: "x",
      fetchUrl: "https://tiles.example.com",
      embedTiles: true,
    });
    expect(offline.failedTileCount).toBe(offline.tileCount);
    expect(offline.svg).not.toContain("OpenStreetMap");
    expect(offline.notes[0]).toContain("could not be fetched");
  });
});

describe("basemap time budget", () => {
  afterEach(() => vi.restoreAllMocks());

  it("stops fetching embedded tiles once 20 s are spent, and counts the rest as failed", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const fetchMock = vi.fn(async () => {
      now += 15_000; // each request takes 15 s
      return new Response("busy", { status: 503 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const view = fitView([LLBG, LLHA], SIZE);
    const basemap = await renderBasemap(view, {
      tileUrl: "x",
      fetchUrl: "https://tiles.example.com",
      embedTiles: true,
    });
    expect(basemap.failedTileCount).toBe(basemap.tileCount);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(4);
  });
});
