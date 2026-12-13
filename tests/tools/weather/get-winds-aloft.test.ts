import { afterEach, describe, expect, it, vi } from "vitest";

import { getWindsAloftTool } from "../../../src/tools/weather";
import { getWindsAloft } from "../../../src/tools/weather/get-winds-aloft/logic";
import { windsAloftChart } from "../../../src/tools/weather/shared/ippc-wind-charts";
import {
  bracketFlightLevel,
  fromComponents,
  interpolateLevels,
} from "../../../src/tools/weather/get-winds-aloft/interpolate";
import { stubFetch } from "../../helpers/stub-fetch";

afterEach(() => vi.unstubAllGlobals());

const level = (hPa: number, speed: number, direction: number, temperature: number) => ({
  [`wind_speed_${String(hPa)}hPa`]: [speed],
  [`wind_direction_${String(hPa)}hPa`]: [direction],
  [`temperature_${String(hPa)}hPa`]: [temperature],
});

const location = (hourly: Record<string, unknown>) => ({
  elevation: 30,
  hourly: { time: ["2026-12-08T12:00"], ...hourly },
});

describe("vertical interpolation", () => {
  it("puts a flight level at its ICAO standard-atmosphere pressure between two model levels", () => {
    const fl340 = bracketFlightLevel(340);
    expect(fl340.targetHpa).toBeCloseTo(250.0, 0);
    expect([fl340.lowerHpa, fl340.upperHpa]).toEqual([250, 225]);
    const fl300 = bracketFlightLevel(300);
    expect(fl300.targetHpa).toBeCloseTo(300.9, 0);
    expect([fl300.lowerHpa, fl300.upperHpa]).toEqual([350, 300]);
    expect(fl300.weight).toBeGreaterThan(0.95);
    const fl10 = bracketFlightLevel(10);
    expect([fl10.lowerHpa, fl10.upperHpa]).toEqual([1000, 975]);
  });

  it("interpolates wind as components, so directions across north average correctly", () => {
    const mid = interpolateLevels(
      { directionDeg: 350, speedKt: 40, temperatureC: -20 },
      { directionDeg: 10, speedKt: 40, temperatureC: -30 },
      0.5,
    );
    expect(mid.directionDeg).toBe(360);
    expect(mid.speedKt).toBeCloseTo(39.4, 1);
    expect(mid.temperatureC).toBe(-25);
  });

  it("converts components back to a 'from' direction", () => {
    expect(fromComponents(0, -10)).toEqual({ directionDeg: 360, speedKt: 10 }); // from the north
    expect(fromComponents(-10, 0).directionDeg).toBe(90); // from the east
    expect(fromComponents(0, 0)).toEqual({ directionDeg: 0, speedKt: 0 });
  });
});

describe("get_winds_aloft", () => {
  const now = new Date("2026-12-08T11:40:00Z");

  it("asks Open-Meteo GFS for the two levels once for all points and interpolates each point", async () => {
    const calls = stubFetch({
      "/v1/gfs": {
        status: 200,
        body: [
          location({ ...level(350, 80, 260, -38), ...level(300, 100, 270, -45) }),
          location({ ...level(350, 20, 10, -40), ...level(300, 30, 20, -48) }),
        ],
      },
    });
    const data = await getWindsAloft(
      {
        points: [
          { latitude: 32, longitude: 34.9, identifier: "LLBG" },
          { latitude: 37.9, longitude: 23.9 },
        ],
        flightLevel: 300,
      },
      now,
    );
    const url = new URL(calls[0] ?? "");
    expect(calls).toHaveLength(1);
    expect(url.searchParams.get("latitude")).toBe("32.0000,37.9000");
    expect(url.searchParams.get("hourly")).toContain("wind_speed_350hPa");
    expect(url.searchParams.get("wind_speed_unit")).toBe("kn");
    expect(url.searchParams.get("start_hour")).toBe("2026-12-08T12:00");
    expect(data.forecastHourUtc).toBe("2026-12-08T12:00:00.000Z");
    const [first, second] = data.points;
    expect(first).toMatchObject({ identifier: "LLBG", windDirectionDeg: 270, windSpeedKt: 100 });
    expect(first?.temperatureC).toBeCloseTo(-44.9, 1);
    // ISA at FL300 is 15 - 1.98 × 30 = -44.4 °C
    expect(first?.isaDeviationC).toBeCloseTo(-0.5, 1);
    expect(second?.identifier).toBeNull();
    expect(data.summary.maxWindSpeedKt).toBe(100);
    // LLBG is off the WAFC London chart, so the reference is NOAA AWC area C
    expect(data.chart).toMatchObject({
      chartFlightLevel: 300,
      source: "WAFC Washington via NOAA AWC",
    });
    expect(data.chart?.url).toMatch(/\/F\d\d_wind_300_c\.gif$/);
    expect(data.method).toContain("350 and 300 hPa");
  });

  it("reports an Open-Meteo error with its message", async () => {
    stubFetch({
      "/v1/gfs": { status: 400, body: { reason: "Parameter start_hour is out of range" } },
    });
    const result = await getWindsAloftTool.execute({
      points: [{ latitude: 32, longitude: 34.9 }],
      flightLevel: 340,
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("HTTP 400");
  });

  it("retries once after HTTP 503, then answers", async () => {
    vi.useFakeTimers({ now });
    let replies = 0;
    const calls = stubFetch({
      "/v1/gfs": () =>
        replies++ === 0
          ? { status: 503 }
          : {
              status: 200,
              body: [location({ ...level(250, 50, 270, -50), ...level(225, 60, 270, -55) })],
            },
    });
    const pending = getWindsAloft(
      { points: [{ latitude: 32, longitude: 34.9 }], flightLevel: 340 },
      now,
    );
    await vi.advanceTimersByTimeAsync(1_000);
    const data = await pending;
    vi.useRealTimers();
    expect(calls).toHaveLength(2);
    expect(data.points[0]?.windSpeedKt).toBe(50);
  });

  it("gives up after a second HTTP 429", async () => {
    vi.useFakeTimers({ now });
    const calls = stubFetch({ "/v1/gfs": { status: 429 } });
    const pending = getWindsAloft(
      { points: [{ latitude: 32, longitude: 34.9 }], flightLevel: 340 },
      now,
    );
    const outcome = expect(pending).rejects.toThrow("HTTP 429");
    await vi.advanceTimersByTimeAsync(1_000);
    await outcome;
    vi.useRealTimers();
    expect(calls).toHaveLength(2);
  });

  it("refuses times outside the GFS forecast range", async () => {
    const calls = stubFetch({});
    await expect(
      getWindsAloft(
        {
          points: [{ latitude: 32, longitude: 34.9 }],
          flightLevel: 340,
          timeUtc: "2027-02-01T00:00:00Z",
        },
        now,
      ),
    ).rejects.toThrow("16 days ahead");
    expect(calls).toHaveLength(0);
  });

  it("picks the nearest published chart level and slot", () => {
    expect(windsAloftChart(320, new Date("2026-12-08T20:30:00Z"))).toMatchObject({
      chartFlightLevel: 300,
      slotUtc: "18",
    });
    expect(windsAloftChart(370, new Date("2026-12-08T23:00:00Z"))).toMatchObject({
      chartFlightLevel: 390,
      slotUtc: "00",
    });
  });

  it("rejects malformed input", async () => {
    const result = await getWindsAloftTool.execute({ points: [], flightLevel: 600 });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("points");
    expect(result.error).toContain("flightLevel");
  });
});
