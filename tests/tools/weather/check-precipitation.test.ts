import { PNG } from "pngjs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { checkPrecipitationTool } from "../../../src/tools/weather";
import {
  classifyPixel,
  echoIntensity,
} from "../../../src/tools/weather/check-precipitation/classify";
import { UNIVERSAL_BLUE } from "../../../src/tools/weather/check-precipitation/palette";
import { pixelCenter, tileCoordinates, tilesCoveringCircle } from "../../../src/utils/web-mercator";
import { stubFetch, type StubReply } from "../../helpers/stub-fetch";

afterEach(() => vi.unstubAllGlobals());

/** A 256 px tile, every pixel `colour` (RRGGBBAA), or `paint` per pixel. */
function tile(colour: string, paint?: (px: number, py: number) => string): Buffer {
  const png = new PNG({ width: 256, height: 256 });
  for (let py = 0; py < 256; py += 1) {
    for (let px = 0; px < 256; px += 1) {
      const hex = paint ? paint(px, py) : colour;
      const offset = (py * 256 + px) * 4;
      for (let channel = 0; channel < 4; channel += 1)
        png.data[offset + channel] = Number.parseInt(hex.slice(channel * 2, channel * 2 + 2), 16);
    }
  }
  return PNG.sync.write(png);
}

const TRANSPARENT = "00000000";
const NO_COVERAGE = "000000ff";
const HEAVY_45_DBZ = "ff4400ff";
const index = {
  status: 200,
  body: {
    version: "2.0",
    generated: 1,
    host: "https://tilecache.rainviewer.com",
    radar: {
      past: [
        { time: 1796661000, path: "/v2/radar/old" },
        { time: 1796661600, path: "/v2/radar/new" },
      ],
    },
  },
};

function stubRadar(
  radar: StubReply,
  coverage: StubReply = { status: 200, bytes: tile(TRANSPARENT) },
) {
  return stubFetch({
    "weather-maps.json": index,
    "/v2/radar/new/": radar,
    "/v2/coverage/": coverage,
  });
}

async function ok(args: Record<string, unknown>) {
  const result = await checkPrecipitationTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("radar decoding", () => {
  it("uses the ATC intensity terms (FAA InFO 07008)", () => {
    expect([29, 30, 40, 41, 50, 51].map(echoIntensity)).toEqual([
      "light",
      "moderate",
      "moderate",
      "heavy",
      "heavy",
      "extreme",
    ]);
  });

  it("maps every table colour to its type and dBZ, and nothing else", () => {
    const rgba = Buffer.from([
      0xff, 0x44, 0x00, 0xff, 0x00, 0x2f, 0xff, 0xff, 0x12, 0x34, 0x56, 0x78, 0, 0, 0, 0,
    ]);
    expect(classifyPixel(rgba, 0)).toEqual({ kind: "echo", type: "rain", minDbz: 45, maxDbz: 45 });
    expect(classifyPixel(rgba, 4)).toMatchObject({ kind: "echo", type: "snow", minDbz: 60 });
    expect(classifyPixel(rgba, 8)).toEqual({ kind: "unclassified" });
    expect(classifyPixel(rgba, 12)).toEqual({ kind: "none" });
    expect(new Set(UNIVERSAL_BLUE.map(([colour]) => colour)).size).toBe(UNIVERSAL_BLUE.length);
  });

  it("converts between positions and Web Mercator tiles", () => {
    const { x, y } = tileCoordinates({ latitude: 32.0114, longitude: 34.8867 }, 7);
    expect([Math.floor(x), Math.floor(y)]).toEqual([76, 51]);
    const center = pixelCenter({ zoom: 7, x: 76, y: 51 }, 127.5, 127.5);
    expect(tileCoordinates(center, 7).x).toBeCloseTo(76.5, 6);
    expect(tilesCoveringCircle(center, 5, 7)).toEqual([{ zoom: 7, x: 76, y: 51 }]);
    // LLBG lies near the tile's southern edge, so a 5 nm circle reaches the next row too.
    expect(tilesCoveringCircle({ latitude: 32.0114, longitude: 34.8867 }, 5, 7)).toHaveLength(2);
    expect(
      tilesCoveringCircle({ latitude: 10, longitude: 179.9 }, 30, 7).map((address) => address.x),
    ).toEqual([127, 0]);
  });
});

describe("check_precipitation", () => {
  it("finds heavy precipitation over the point, from the newest frame, with attribution", async () => {
    const calls = stubRadar({ status: 200, bytes: tile(HEAVY_45_DBZ) });
    const data = await ok({ latitude: 32.0114, longitude: 34.8867, radiusNm: 10 });
    expect(calls.some((url) => url.includes("/v2/radar/new/256/7/76/51/2/0_1.png"))).toBe(true);
    expect(data).toMatchObject({
      frameTimeUtc: new Date(1796661600 * 1000).toISOString(),
      radarCoveragePct: 100,
      hasPrecipitation: true,
      precipitationPct: 100,
      intensityPct: { light: 0, moderate: 0, heavy: 100, extreme: 0 },
      maxReflectivityDbz: 45,
      maxIntensity: "heavy",
    });
    expect(data.nearestHeavyPrecipitation?.distanceNm).toBeLessThan(1);
    expect(data.attribution).toContain("RainViewer");
  });

  it("gives the distance and bearing of the nearest echo", async () => {
    // Echo only in the tile's left half, i.e. west of the centre pixel column.
    stubRadar({
      status: 200,
      bytes: tile(TRANSPARENT, (px) => (px < 100 ? "88ddeeff" : TRANSPARENT)),
    });
    const center = pixelCenter({ zoom: 7, x: 76, y: 52 }, 128, 128);
    const data = await ok({ ...center, radiusNm: 25 });
    expect(data.maxIntensity).toBe("light");
    expect(data.nearestPrecipitation?.bearingDeg).toBeGreaterThan(260);
    expect(data.nearestPrecipitation?.bearingDeg).toBeLessThan(280);
    expect(data.nearestPrecipitation?.distanceNm).toBeGreaterThan(10);
    expect(data.nearestHeavyPrecipitation).toBeNull();
  });

  it("says 'no radar coverage' instead of 'dry' where the mask is opaque", async () => {
    stubRadar({ status: 200, bytes: tile(TRANSPARENT) }, { status: 200, bytes: tile(NO_COVERAGE) });
    const data = await ok({ latitude: 31, longitude: 20, radiusNm: 20 });
    expect(data.radarCoveragePct).toBe(0);
    expect(data.hasPrecipitation).toBe(false);
    expect(data.notes[0]).toContain("No weather radar covers this area");
  });

  it("reports RainViewer failures", async () => {
    stubFetch({ "weather-maps.json": { status: 429 } });
    const busy = await checkPrecipitationTool.execute({ latitude: 32, longitude: 34.9 });
    expect(busy.success).toBe(false);
    if (!busy.success) expect(busy.error).toContain("HTTP 429");

    stubRadar({ status: 500 });
    const tileError = await checkPrecipitationTool.execute({ latitude: 32, longitude: 34.9 });
    expect(tileError.success).toBe(false);

    // A frame path that would move the tile URL off RainViewer's host is refused, never fetched.
    const calls = stubFetch({
      "weather-maps.json": {
        status: 200,
        body: { ...index.body, radar: { past: [{ time: 1796661600, path: "@evil.example/x" }] } },
      },
    });
    const hijack = await checkPrecipitationTool.execute({ latitude: 32, longitude: 34.9 });
    expect(hijack.success).toBe(false);
    expect(calls.some((url) => url.includes("evil.example"))).toBe(false);
  });

  it("rejects positions outside the radar map and over-large radii", async () => {
    const result = await checkPrecipitationTool.execute({
      latitude: 88,
      longitude: 0,
      radiusNm: 500,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("latitude");
    expect(result.error).toContain("radiusNm");
  });
});
