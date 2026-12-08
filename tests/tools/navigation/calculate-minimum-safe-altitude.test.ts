import { PNG } from "pngjs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { calculateMinimumSafeAltitudeTool } from "../../../src/tools/navigation";
import {
  chooseZoom,
  highestInTile,
} from "../../../src/tools/navigation/calculate-minimum-safe-altitude/logic";
import { terrariumElevationM } from "../../../src/tools/navigation/calculate-minimum-safe-altitude/terrain";
import { tileCoordinates, tilesCoveringCircle } from "../../../src/utils/web-mercator";

/** A 256 px Terrarium tile at `elevationM`, with one pixel at `peak` when given. */
function terrainTile(
  elevationM: number,
  peak?: { px: number; py: number; elevationM: number },
): Buffer {
  const png = new PNG({ width: 256, height: 256 });
  const encode = (offset: number, metres: number) => {
    const value = metres + 32768;
    png.data[offset] = Math.floor(value / 256);
    png.data[offset + 1] = Math.floor(value) % 256;
    png.data[offset + 2] = Math.round((value % 1) * 256);
    png.data[offset + 3] = 255;
  };
  for (let offset = 0; offset < png.data.length; offset += 4) encode(offset, elevationM);
  if (peak) encode((peak.py * 256 + peak.px) * 4, peak.elevationM);
  return PNG.sync.write(png);
}

const stubTiles = (body: Buffer) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () => new Response(new Uint8Array(body), { headers: { "content-type": "image/png" } }),
    ),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("calculate_minimum_safe_altitude", () => {
  it("adds the clearance to the highest terrain and rounds up to 100 ft", async () => {
    stubTiles(terrainTile(500));
    const result = await calculateMinimumSafeAltitudeTool.execute({
      latitude: 32.81,
      longitude: 35.04,
      radiusNm: 10,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.highestTerrainFt).toBe(1641); // 500 m
    expect(result.data.minimumSafeAltitudeFt).toBe(2700);
    expect(result.data.clearanceFt).toBe(1000);
    expect(result.data.tileCount).toBeLessThanOrEqual(16);
    expect(result.data.attribution).toMatch(/Terrarium/);
  });

  it("takes open water as sea level, not the sea floor", async () => {
    stubTiles(terrainTile(-50));
    const result = await calculateMinimumSafeAltitudeTool.execute({
      latitude: 33.5,
      longitude: 33.5,
      radiusNm: 5,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.highestTerrainFt).toBe(0);
    expect(result.data.minimumSafeAltitudeFt).toBe(1000);
    expect(result.data.notes.join(" ")).toMatch(/sea level/);
  });

  it("explains a tile that is not a PNG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>maintenance</html>")),
    );
    const result = await calculateMinimumSafeAltitudeTool.execute({
      latitude: 32.81,
      longitude: 35.04,
      radiusNm: 2,
    });
    expect(!result.success && result.error).toMatch(/other than a PNG/);
  });

  it("uses 2,000 ft clearance when asked", async () => {
    stubTiles(terrainTile(500));
    const result = await calculateMinimumSafeAltitudeTool.execute({
      latitude: 32.81,
      longitude: 35.04,
      radiusNm: 5,
      clearanceFt: 2000,
    });
    expect(result.success && result.data.minimumSafeAltitudeFt).toBe(3700);
  });

  it("rejects a clearance other than 1,000 or 2,000 ft and an out-of-range radius", async () => {
    const clearance = await calculateMinimumSafeAltitudeTool.execute({
      latitude: 32,
      longitude: 35,
      clearanceFt: 1500,
    });
    const radius = await calculateMinimumSafeAltitudeTool.execute({
      latitude: 32,
      longitude: 35,
      radiusNm: 80,
    });
    expect(clearance.success).toBe(false);
    expect(radius.success).toBe(false);
  });

  it("fails with an actionable error when the tile host is down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("unavailable", { status: 503 })),
    );
    const result = await calculateMinimumSafeAltitudeTool.execute({
      latitude: 32.81,
      longitude: 35.04,
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/Terrain tiles unavailable \(HTTP 503/);
  });

  it("decodes Terrarium pixels", () => {
    const pixels = Buffer.from([128, 0, 128, 255, 127, 255, 0, 255]);
    expect(terrariumElevationM(pixels, 0)).toBe(0.5);
    expect(terrariumElevationM(pixels, 4)).toBe(-1);
  });

  it("counts only pixels inside the circle", () => {
    const centre = { latitude: 32.81, longitude: 35.04 };
    const position = tileCoordinates(centre, 12);
    const tile = { zoom: 12, x: Math.floor(position.x), y: Math.floor(position.y) };
    const peakInCorner = PNG.sync.read(terrainTile(100, { px: 0, py: 0, elevationM: 3000 })).data;
    // The centre's tile is about 4 nm wide: its top-left pixel is: outside a 0.5 nm circle, inside a 20 nm one.
    expect(highestInTile(peakInCorner, tile, { center: centre, radiusNm: 20 })?.elevationM).toBe(
      3000,
    );
    expect(
      highestInTile(peakInCorner, tile, { center: centre, radiusNm: 0.5 })?.elevationM ?? 100,
    ).toBe(100);
  });

  it("picks the finest zoom that needs no more than 16 tiles", () => {
    const circle = { center: { latitude: 32.81, longitude: 35.04 }, radiusNm: 25 };
    const zoom = chooseZoom(circle);
    expect(tilesCoveringCircle(circle.center, circle.radiusNm, zoom).length).toBeLessThanOrEqual(
      16,
    );
    expect(tilesCoveringCircle(circle.center, circle.radiusNm, zoom + 1).length).toBeGreaterThan(
      16,
    );
  });
});
