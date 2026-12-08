import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fetchTileDataUri,
  mapTileConfig,
  osmAttributionSvg,
  OSM_TILE_URL,
} from "../../src/utils/map-tiles";

describe("mapTileConfig", () => {
  it("defaults to OpenStreetMap, not embedded", () => {
    expect(mapTileConfig({})).toEqual({
      tileUrl: OSM_TILE_URL,
      fetchUrl: OSM_TILE_URL,
      embedTiles: false,
    });
  });

  it("uses AERO_MAP_TILE_URL for links and fetches when it is absolute", () => {
    const config = mapTileConfig({
      AERO_MAP_TILE_URL: "https://tiles.example.com/osm/",
      AERO_MAP_EMBED_TILES: "true",
    });
    expect(config).toEqual({
      tileUrl: "https://tiles.example.com/osm",
      fetchUrl: "https://tiles.example.com/osm",
      embedTiles: true,
    });
  });

  it("keeps a relative proxy path for links but fetches embedded tiles from OpenStreetMap", () => {
    const config = mapTileConfig({ AERO_MAP_TILE_URL: "/api/tiles" });
    expect(config.tileUrl).toBe("/api/tiles");
    expect(config.fetchUrl).toBe(OSM_TILE_URL);
  });

  it("still reads the legacy ROUTE_MAP_* variables", () => {
    const config = mapTileConfig({
      ROUTE_MAP_TILE_BASE_URL: "https://app.example.com/",
      ROUTE_MAP_EMBED_TILES: "true",
      ROUTE_MAP_TILE_FETCH_BASE_URL: "https://fetch.example.com",
    });
    expect(config).toEqual({
      tileUrl: "https://app.example.com/api/tiles",
      fetchUrl: "https://fetch.example.com",
      embedTiles: true,
    });
  });

  it("AERO_MAP_EMBED_TILES overrides the legacy flag", () => {
    expect(
      mapTileConfig({ AERO_MAP_EMBED_TILES: "false", ROUTE_MAP_EMBED_TILES: "true" }).embedTiles,
    ).toBe(false);
  });
});

const TILE = { zoom: 1, x: 0, y: 0 };

describe("fetchTileDataUri", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fetches {z}/{x}/{y}.png with the package User-Agent", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(new Uint8Array([1, 2, 3]), {
          headers: { "Content-Type": "image/jpeg; charset=binary" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await fetchTileDataUri("https://tiles.example.com/", { zoom: 7, x: 70, y: 50 })).toBe(
      "data:image/jpeg;base64,AQID",
    );
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://tiles.example.com/7/70/50.png");
    expect((init.headers as Record<string, string>)["User-Agent"]).toMatch(/^ai-aero-tools\//);
  });

  it("returns null for a body that is not an image or is far too large for a tile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("<html>login</html>", { headers: { "Content-Type": "text/html" } }),
      ),
    );
    expect(await fetchTileDataUri(OSM_TILE_URL, TILE)).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(new Uint8Array(1_000_001), { headers: { "Content-Type": "image/png" } }),
      ),
    );
    expect(await fetchTileDataUri(OSM_TILE_URL, TILE)).toBeNull();
  });

  it("returns null on an HTTP error or a network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 429 })),
    );
    expect(await fetchTileDataUri(OSM_TILE_URL, TILE)).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("offline"))),
    );
    expect(await fetchTileDataUri(OSM_TILE_URL, TILE)).toBeNull();
  });
});

describe("osmAttributionSvg", () => {
  it("renders the OpenStreetMap credit", () => {
    expect(osmAttributionSvg(100, 50)).toContain("© OpenStreetMap contributors");
  });
});
