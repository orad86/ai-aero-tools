import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { safeFetchBuffer } = vi.hoisted(() => ({ safeFetchBuffer: vi.fn() }));
vi.mock("../../../src/utils/safe-fetch", () => ({ safeFetchBuffer }));

import { getWeatherChartTool } from "../../../src/tools/weather";
import {
  awcWindChartUrl,
  expectedLatestRun,
  nearestForecastHour,
  runFromLastModified,
} from "../../../src/tools/weather/shared/awc-wind-charts";
import {
  chooseWindChartSource,
  isOnIppcChart,
  nearestLevel,
} from "../../../src/tools/weather/shared/wind-chart-areas";
import { clearChartImageCache } from "../../../src/utils/weather/chart-image";

const GIF_HEADER = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const image = (header: number[], size = 64) => {
  const buffer = Buffer.alloc(size);
  Buffer.from(header).copy(buffer);
  return buffer;
};

const LLBG = { latitude: 32.0114, longitude: 34.8867, identifier: "LLBG" };
const LGAV = { latitude: 37.9364, longitude: 23.9445, identifier: "LGAV" };
const EDDF = { latitude: 50.0333, longitude: 8.5706, identifier: "EDDF" };
const LFPG = { latitude: 49.0097, longitude: 2.5478, identifier: "LFPG" };
const KJFK = { latitude: 40.6398, longitude: -73.7789, identifier: "KJFK" };

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toUTCString();

beforeEach(() => {
  clearChartImageCache();
  safeFetchBuffer.mockReset().mockImplementation((url: string) =>
    Promise.resolve({
      buffer: url.includes("ippc.no") ? image(PNG_HEADER) : image(GIF_HEADER),
      lastModified: hoursAgo(1),
    }),
  );
});
afterEach(() => vi.useRealTimers());

async function ok(args: Record<string, unknown>) {
  const result = await getWeatherChartTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

async function fails(args: Record<string, unknown>) {
  const result = await getWeatherChartTool.execute(args);
  if (result.success) throw new Error("expected a failure");
  return result.error;
}

describe("wind chart source and area", () => {
  it("uses WAFC London only when every point is on its chart", () => {
    expect(isOnIppcChart([EDDF, LFPG])).toBe(true);
    expect(isOnIppcChart([LGAV])).toBe(true);
    expect(isOnIppcChart([LLBG])).toBe(false);
    expect(chooseWindChartSource([EDDF, LFPG], undefined)).toMatchObject({ source: "ippc" });
  });

  it("otherwise picks the smallest AWC area holding every point, or the one asked for", () => {
    expect(chooseWindChartSource([LLBG, LGAV], undefined)).toMatchObject({
      source: "awc",
      area: "c",
    });
    expect(chooseWindChartSource([EDDF, KJFK], undefined)).toMatchObject({ area: "h" });
    const sydney = { latitude: -33.95, longitude: 151.18 };
    const losAngeles = { latitude: 33.94, longitude: -118.41 };
    expect(chooseWindChartSource([sydney, losAngeles], undefined)).toMatchObject({ area: "f" });
    expect(chooseWindChartSource([EDDF], "d")).toMatchObject({ source: "awc", area: "d" });
  });

  it("refuses points no single area holds, naming the areas", () => {
    expect(() =>
      chooseWindChartSource(
        [
          { latitude: 0, longitude: 0 },
          { latitude: 0, longitude: 179 },
        ],
        undefined,
      ),
    ).toThrow(/No single AWC wind chart area.*area \(a, b1/);
  });

  it("takes the nearest published level, the lower one on a tie", () => {
    const levels = [50, 100, 180, 240, 300, 340, 390, 450, 630];
    expect(nearestLevel(levels, 270)).toBe(240);
    expect(nearestLevel(levels, 350)).toBe(340);
    expect(nearestLevel(levels, 10)).toBe(50);
  });
});

describe("AWC run and forecast hour", () => {
  it("infers the run from the time and from Last-Modified", () => {
    expect(expectedLatestRun(new Date("2026-12-10T15:30:00Z")).toISOString()).toBe(
      "2026-12-10T06:00:00.000Z",
    );
    expect(expectedLatestRun(new Date("2026-12-10T16:00:00Z")).toISOString()).toBe(
      "2026-12-10T12:00:00.000Z",
    );
    expect(runFromLastModified("Thu, 10 Dec 2026 15:50:44 GMT").toISOString()).toBe(
      "2026-12-10T12:00:00.000Z",
    );
  });

  it("picks the forecast hour nearest the valid time, within F06-F36", () => {
    const run = new Date("2026-12-10T12:00:00Z");
    expect(nearestForecastHour(run, new Date("2026-12-11T12:00:00Z"))).toBe(24);
    expect(nearestForecastHour(run, new Date("2026-12-10T13:00:00Z"))).toBe(6);
    expect(nearestForecastHour(run, new Date("2026-12-20T00:00:00Z"))).toBe(36);
    expect(awcWindChartUrl("c", 50, 6)).toBe(
      "https://aviationweather.gov/data/products/fax/F06_wind_050_c.gif",
    );
  });
});

describe("get_weather_chart", () => {
  it("returns AWC area C wind charts as images for an Israel-Greece route", async () => {
    const data = await ok({
      chart: "winds_aloft",
      routePoints: [LLBG, LGAV],
      flightLevels: [100, 270],
    });
    expect(data.charts.map((chart) => chart.url)).toEqual([
      expect.stringMatching(/\/F\d\d_wind_100_c\.gif$/),
      expect.stringMatching(/\/F\d\d_wind_240_c\.gif$/),
    ]);
    expect(data.charts[1]).toMatchObject({
      flightLevel: 240,
      requestedFlightLevel: 270,
      area: "C",
      source: "WAFC Washington via NOAA AWC",
      isImageIncluded: true,
    });
    const [first] = data.charts;
    const hour = Number(/\/F(\d\d)_/.exec(first?.url ?? "")?.[1]);
    expect(Date.parse(first?.validUtc ?? "") - Date.parse(first?.runUtc ?? "")).toBe(
      hour * 3_600_000,
    );
    expect(data.images.map((entry) => entry.mimeType)).toEqual(["image/gif", "image/gif"]);
    expect(data.notes[0]).toContain("AWC area C");
    expect(data.readingGuide).toContain("Wind barbs");
  });

  it("uses the WAFC London chart (a PNG served as TIFF) for a route on it", async () => {
    const data = await ok({ chart: "winds_aloft", routePoints: [EDDF, LFPG], flightLevels: [340] });
    expect(data.charts[0]).toMatchObject({ area: "EUR/NAT", kind: "winds_aloft" });
    expect(data.charts[0]?.url).toContain("ippc.no");
    expect(data.images[0]?.mimeType).toBe("image/png");
  });

  it("re-picks the forecast hour when Last-Modified shows a newer run", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T15:55:00Z"), toFake: ["Date"] });
    safeFetchBuffer.mockImplementation(() =>
      Promise.resolve({ buffer: image(GIF_HEADER), lastModified: "Thu, 10 Dec 2026 15:50:44 GMT" }),
    );
    const data = await ok({
      chart: "winds_aloft",
      area: "c",
      flightLevels: [340],
      validTimeUtc: "2026-12-11T12:00:00Z",
    });
    const urls = safeFetchBuffer.mock.calls.map((call) => String(call[0]));
    expect(urls).toEqual([
      expect.stringContaining("F30_wind_340_c"),
      expect.stringContaining("F24_wind_340_c"),
    ]);
    expect(data.charts[0]).toMatchObject({
      runUtc: "2026-12-10T12:00:00.000Z",
      validUtc: "2026-12-11T12:00:00.000Z",
    });
  });

  it("returns the SIGWX Middle East chart, or URLs only without images", async () => {
    const sigwx = await ok({ chart: "sigwx", chartArea: "middle_east", routePoints: [LLBG] });
    expect(sigwx.charts[0]?.url).toContain("F24_sigwx_mid_mea");
    expect(sigwx.images).toHaveLength(1);
    expect(sigwx.readingGuide).toContain("LLBG (32.01, 34.89)");
    const bare = await ok({ chart: "sigwx", includeImage: false });
    expect(bare.images).toEqual([]);
    expect(bare.charts[0]?.isImageIncluded).toBe(false);
  });

  it("leaves out images past the response budget, with a note", async () => {
    safeFetchBuffer.mockImplementation(() =>
      Promise.resolve({ buffer: image(GIF_HEADER, 1_500_000), lastModified: hoursAgo(1) }),
    );
    const data = await ok({ chart: "winds_aloft", area: "c", flightLevels: [100, 240, 340] });
    expect(data.charts.map((chart) => chart.isImageIncluded)).toEqual([true, true, false]);
    expect(data.images).toHaveLength(2);
    expect(data.notes.join(" ")).toContain("image left out");
  });

  it("notes a level that fails and fails when none loads", async () => {
    safeFetchBuffer.mockImplementation((url: string) =>
      url.includes("_340_")
        ? Promise.reject(new Error("HTTP 404"))
        : Promise.resolve({ buffer: image(GIF_HEADER), lastModified: hoursAgo(1) }),
    );
    const partial = await ok({ chart: "winds_aloft", area: "c", flightLevels: [100, 340] });
    expect(partial.charts).toHaveLength(1);
    expect(partial.notes.join(" ")).toContain("HTTP 404");
    safeFetchBuffer.mockRejectedValue(new Error("offline"));
    clearChartImageCache();
    expect(await fails({ chart: "winds_aloft", area: "c", flightLevels: [100] })).toContain(
      "No wind chart could be loaded",
    );
  });

  it("asks for flight levels and a route or area for wind charts", async () => {
    expect(await fails({ chart: "winds_aloft", area: "c" })).toContain(
      "winds_aloft needs flightLevels",
    );
    expect(await fails({ chart: "winds_aloft", flightLevels: [100] })).toContain(
      "winds_aloft needs routePoints or area",
    );
  });
});
