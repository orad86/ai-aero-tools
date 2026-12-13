import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { safeFetchBuffer } = vi.hoisted(() => ({ safeFetchBuffer: vi.fn() }));
vi.mock("../../../src/utils/safe-fetch", () => ({ safeFetchBuffer }));

import { analyzeSigwxChartsTool } from "../../../src/tools/weather";
import { sigwxAreaFor, sigwxCandidates } from "../../../src/tools/weather/shared/sigwx-charts";
import { clearChartImageCache } from "../../../src/utils/weather/chart-image";
import { stubFetch } from "../../helpers/stub-fetch";
import { NOW_S } from "./fixtures";

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const route = [
  { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
  { latitude: 37.9364, longitude: 23.9445, identifier: "LGAV" },
];

beforeEach(() => {
  safeFetchBuffer.mockReset().mockResolvedValue({ buffer: PNG_BYTES, contentType: "image/png" });
  clearChartImageCache();
  stubFetch({
    isigmet: {
      status: 200,
      body: [
        {
          firId: "LGGG",
          hazard: "TURB",
          qualifier: "SEV",
          validTimeFrom: NOW_S - 60,
          validTimeTo: NOW_S + 3600,
          rawSigmet: "LGGG SIGMET 2",
          coords: [
            { lat: 35, lon: 24 },
            { lat: 35, lon: 26 },
            { lat: 36, lon: 26 },
            { lat: 36, lon: 24 },
          ],
        },
      ],
    },
    airsigmet: { status: 200, body: [] },
  });
});
afterEach(() => vi.unstubAllGlobals());

async function ok(args: Record<string, unknown>) {
  const result = await analyzeSigwxChartsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("analyze_sigwx_charts", () => {
  it("returns the AWC EUR chart as an image with a reading guide, and the SIGMETs near the route", async () => {
    const data = await ok({
      routePoints: route,
      validTimeUtc: "2026-12-08T13:10:00Z",
      sigmetRadiusNm: 100,
    });
    expect(data.chart).toMatchObject({
      url: "https://aviationweather.gov/data/products/fax/F24_sigwx_mid_eur.gif",
      slotUtc: null,
      area: "EUR",
    });
    expect(data.images).toEqual([
      { mimeType: "image/png", data: PNG_BYTES.toString("base64"), title: "SIGWX FL100-450 EUR" },
    ]);
    expect(data.chart.isImageIncluded).toBe(true);
    expect(data.readingGuide).toContain("LLBG (32.01, 34.89) - LGAV (37.94, 23.94)");
    expect(data.readingGuide).toContain("not official data");
    expect(data.sigmets.map((sigmet) => sigmet.fir)).toEqual(["LGGG"]);
  });

  it("falls back to the en.vedur.is chart for the nearest slot when AWC fails, and notes it", async () => {
    safeFetchBuffer.mockRejectedValueOnce(new Error("HTTP 404"));
    const data = await ok({ routePoints: route, validTimeUtc: "2026-12-08T13:10:00Z" });
    expect(data.chart).toMatchObject({
      url: "https://en.vedur.is/photos/flugkort/PGDE14_EGRR_1200.png",
      slotUtc: "12",
    });
    expect(data.notes[0]).toContain("HTTP 404");
  });

  it("skips a chart the server has not updated for more than 30 hours", async () => {
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toUTCString();
    safeFetchBuffer
      .mockResolvedValueOnce({
        buffer: PNG_BYTES,
        contentType: "image/png",
        lastModified: hoursAgo(65),
      })
      .mockResolvedValueOnce({
        buffer: PNG_BYTES,
        contentType: "image/png",
        lastModified: hoursAgo(5),
      });
    const data = await ok({ routePoints: route });
    expect(data.chart.url).toContain("en.vedur.is");
    expect(data.chart.lastModifiedUtc).not.toBeNull();
    expect(data.notes[0]).toMatch(/aviationweather\.gov.*not updated since .*\(65 h; limit 30 h\)/);
  });

  it("fails rather than read a stale chart when every candidate is stale", async () => {
    safeFetchBuffer.mockResolvedValue({
      buffer: PNG_BYTES,
      contentType: "image/png",
      lastModified: new Date(Date.now() - 40 * 3_600_000).toUTCString(),
    });
    const result = await analyzeSigwxChartsTool.execute({ routePoints: route });
    expect(result.success).toBe(false);
  });

  it("returns the URL and metadata only when includeImage is false", async () => {
    const data = await ok({ routePoints: route, includeImage: false });
    expect(data.images).toEqual([]);
    expect(data.chart).toMatchObject({ isImageIncluded: false, area: "EUR" });
  });

  it("selects slots and areas", () => {
    expect(sigwxCandidates("eur", new Date("2026-12-08T22:00:00Z"))[1]?.slotUtc).toBe("00");
    expect(sigwxCandidates("eur", new Date("2026-12-08T16:00:00Z"))[1]?.slotUtc).toBe("18");
    expect(sigwxCandidates("middle_east", new Date())).toEqual([
      expect.objectContaining({ area: "Middle East", slotUtc: null }),
    ]);
  });

  it("serves the North Atlantic and the WAFS high-level areas, and picks one for a long-haul route", async () => {
    expect(sigwxCandidates("nat", new Date())[0]?.url).toMatch(/F24_sigwx_mid_nat\.gif$/);
    expect(sigwxCandidates("h", new Date())[0]).toMatchObject({
      url: expect.stringMatching(/F24_sigwx_hi_h\.gif$/),
      levels: "high level (FL250 and up)",
    });
    const egllKjfk = [
      { latitude: 51.47, longitude: -0.4543 },
      { latitude: 55, longitude: -30 },
      { latitude: 40.6398, longitude: -73.7789 },
    ];
    expect(sigwxAreaFor("auto", egllKjfk).area).toBe("h");
    const klaxRjtt = [
      { latitude: 33.9425, longitude: -118.408 },
      { latitude: 35.5523, longitude: 139.78 },
    ];
    expect(sigwxAreaFor("auto", klaxRjtt).note).toContain("smallest high-level chart");
    expect(sigwxAreaFor("eur", egllKjfk)).toEqual({ area: "eur", note: null });
    expect(() => sigwxAreaFor("auto", [])).toThrow("needs routePoints");
    const aroundTheWorld = [
      { latitude: 51, longitude: 0 },
      { latitude: -33, longitude: 151 },
      { latitude: 40, longitude: -74 },
    ];
    expect(() => sigwxAreaFor("auto", aroundTheWorld)).toThrow("No single SIGWX area");
  });

  it("reads the high-level chart of the route's area with chartArea auto", async () => {
    const result = await analyzeSigwxChartsTool.execute({
      routePoints: [
        { latitude: 51.47, longitude: -0.4543, identifier: "EGLL" },
        { latitude: 40.6398, longitude: -73.7789, identifier: "KJFK" },
      ],
      chartArea: "auto",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.chart.url).toMatch(/F24_sigwx_hi_h\.gif$/);
    expect(result.data.notes[0]).toContain("SIGWX area H");
  });

  it("fails when no chart loads", async () => {
    safeFetchBuffer.mockRejectedValue(new Error("offline"));
    const noChart = await analyzeSigwxChartsTool.execute({ routePoints: route });
    expect(noChart.success).toBe(false);
    if (!noChart.success) expect(noChart.error).toContain("No SIGWX chart could be loaded");
  });

  it("needs no key and rejects an empty route", async () => {
    expect(analyzeSigwxChartsTool.meta.requiresEnv).toEqual([]);
    expect((await analyzeSigwxChartsTool.execute({ routePoints: [] })).success).toBe(false);
  });
});
