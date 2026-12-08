import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { safeFetchBuffer, callWeatherModel } = vi.hoisted(() => ({
  safeFetchBuffer: vi.fn(),
  callWeatherModel: vi.fn(),
}));
vi.mock("../../../src/utils/safe-fetch", () => ({ safeFetchBuffer }));
vi.mock("../../../src/utils/llm", () => ({ callWeatherModel }));

import { analyzeSigwxChartsTool } from "../../../src/tools/weather";
import { sigwxCandidates } from "../../../src/tools/weather/analyze-sigwx-charts/charts";
import { stubFetch } from "../../helpers/stub-fetch";
import { NOW_S } from "./fixtures";

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const reading = {
  chartTitle: "PGDE14 EGRR 071200",
  issuedTime: "12 UTC ON 07 DEC 2026",
  validTime: "12 UTC ON 08 DEC 2026",
  featuresNearRoute: [
    {
      type: "turbulence",
      description: "Area 1, CAT",
      flightLevels: "FL160-FL400",
      location: "over Crete, on the route",
    },
  ],
  summary: "Moderate turbulence FL160-400 near Crete.",
};
const route = [
  { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" },
  { latitude: 37.9364, longitude: 23.9445, identifier: "LGAV" },
];

beforeEach(() => {
  safeFetchBuffer.mockReset().mockResolvedValue({ buffer: PNG_BYTES, contentType: "image/png" });
  callWeatherModel.mockReset().mockResolvedValue("```json\n" + JSON.stringify(reading) + "\n```");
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
  it("reads the AWC EUR chart and adds the SIGMETs near the route", async () => {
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
    expect(data.reading).toEqual(reading);
    expect(data.method).toContain("interpretation, not official data");
    const call = callWeatherModel.mock.calls[0]?.[0] as { imageUrl: string; user: string };
    expect(call.imageUrl).toBe(`data:image/png;base64,${PNG_BYTES.toString("base64")}`);
    expect(call.user).toContain("LLBG (32.01, 34.89) - LGAV (37.94, 23.94)");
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
    expect(callWeatherModel).not.toHaveBeenCalled();
  });

  it("selects slots and areas", () => {
    expect(sigwxCandidates("eur", new Date("2026-12-08T22:00:00Z"))[1]?.slotUtc).toBe("00");
    expect(sigwxCandidates("eur", new Date("2026-12-08T16:00:00Z"))[1]?.slotUtc).toBe("18");
    expect(sigwxCandidates("middle_east", new Date())).toEqual([
      expect.objectContaining({ area: "Middle East", slotUtc: null }),
    ]);
  });

  it("fails on a reading that is not the expected JSON, or when no chart loads", async () => {
    callWeatherModel.mockResolvedValueOnce("I cannot read this chart.");
    const garbled = await analyzeSigwxChartsTool.execute({ routePoints: route });
    expect(garbled.success).toBe(false);
    if (!garbled.success) expect(garbled.error).toContain("not valid JSON");

    callWeatherModel.mockResolvedValueOnce(
      JSON.stringify({ ...reading, featuresNearRoute: [{ type: "dragons" }] }),
    );
    const wrongShape = await analyzeSigwxChartsTool.execute({ routePoints: route });
    expect(wrongShape.success).toBe(false);

    safeFetchBuffer.mockRejectedValue(new Error("offline"));
    const noChart = await analyzeSigwxChartsTool.execute({ routePoints: route });
    expect(noChart.success).toBe(false);
    if (!noChart.success) expect(noChart.error).toContain("No SIGWX chart could be loaded");
  });

  it("declares its OpenAI key and rejects an empty route", async () => {
    expect(analyzeSigwxChartsTool.meta.requiresEnv).toEqual(["OPENAI_API_KEY"]);
    expect((await analyzeSigwxChartsTool.execute({ routePoints: [] })).success).toBe(false);
  });
});
