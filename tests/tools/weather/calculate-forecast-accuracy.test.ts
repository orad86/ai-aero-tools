import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { calculateForecastAccuracyTool } from "../../../src/tools/weather";
import {
  calculateForecastAccuracy,
  clearForecastAccuracyCache,
} from "../../../src/tools/weather/calculate-forecast-accuracy/logic";
import { calculateForecastAccuracyInput } from "../../../src/tools/weather/calculate-forecast-accuracy/schema";
import { quickConnectGet } from "../../../src/utils/quick-connect";
import { stubFetch } from "../../helpers/stub-fetch";

vi.mock("../../../src/utils/quick-connect", () => ({ quickConnectGet: vi.fn() }));

const now = new Date("2026-12-29T10:00:00Z");
const archive = vi.mocked(quickConnectGet);

const stubMetars = (...lines: string[]) =>
  archive.mockImplementation(
    async () => new Response(["station,valid,drct,sknt", ...lines, ""].join("\n")),
  );

/** One forecast per [hour, speed, direction]. */
const stubForecast = (...hours: [string, number | null, number | null][]) =>
  stubFetch({
    "previous-runs-api.open-meteo.com": {
      status: 200,
      body: {
        elevation: 36,
        hourly: {
          time: hours.map(([time]) => time),
          wind_speed_10m_previous_day1: hours.map(([, speed]) => speed),
          wind_direction_10m_previous_day1: hours.map(([, , direction]) => direction),
        },
      },
    },
  });

const run = (input: Record<string, unknown>) =>
  calculateForecastAccuracy(calculateForecastAccuracyInput.parse({ icao: "LLBG", ...input }), now);

beforeEach(() => {
  clearForecastAccuracyCache();
  archive.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("calculate_forecast_accuracy", () => {
  it("compares each hour with its nearest METAR, overall and by season and 6-hour block", async () => {
    stubMetars(
      "LLBG,2026-06-30 11:50,280.00,14.00",
      "LLBG,2026-06-30 12:50,290.00,10.00",
      "LLBG,2026-12-01 05:50,100.00,6.00",
    );
    stubForecast(
      ["2026-06-30T12:00", 10, 270],
      ["2026-06-30T13:00", 11, 300],
      ["2026-12-01T06:00", 8, 110],
    );
    const data = await run({ startDate: "2026-06-30", endDate: "2026-12-01", minSampleCount: 2 });

    expect(data.overall).toMatchObject({
      sampleCount: 3,
      hasFewSamples: false,
      speedBiasKt: -0.3, // (-4 + 1 + 2) / 3
      speedMeanAbsoluteErrorKt: 2.3, // (4 + 1 + 2) / 3
      directionBiasDeg: 3, // (-10 + 10 + 10) / 3
      directionMeanAbsoluteErrorDeg: 10,
    });
    expect(data.blocks.map((block) => [block.season, block.hoursUtc, block.sampleCount])).toEqual([
      ["dec_feb", "06-12", 1],
      ["jun_aug", "12-18", 2],
    ]);
    expect(data.blocks[1]).toMatchObject({ meanForecastSpeedKt: 10.5, meanObservedSpeedKt: 12 });
    expect(data.blocks.map((block) => block.hasFewSamples)).toEqual([true, false]);
    expect(data.notes.join(" ")).toContain("1 have fewer than 2 hours of speed and 1 of direction");
    expect(data.notes[0]).toContain("not a TAF");
  });

  it("puts January and February in the season of the December before", async () => {
    stubMetars(
      "LLBG,2026-01-10 00:00,100,6",
      "LLBG,2026-02-10 00:00,100,6",
      "LLBG,2026-03-10 00:00,100,6",
    );
    stubForecast(
      ["2026-01-10T00:00", 6, 100],
      ["2026-02-10T00:00", 6, 100],
      ["2026-03-10T00:00", 6, 100],
    );
    const { blocks } = await run({ startDate: "2026-01-10", endDate: "2026-03-10" });
    expect(blocks.map((block) => [block.season, block.sampleCount])).toEqual([
      ["dec_feb", 2],
      ["mar_may", 1],
    ]);
  });

  it("uses the closer of two METARs in an hour, whichever comes first", async () => {
    stubMetars("EGLL,2026-12-01 05:50,100,6", "EGLL,2026-12-01 06:20,100,20");
    stubForecast(["2026-12-01T06:00", 6, 100]);
    const data = await run({ icao: "EGLL", startDate: "2026-12-01", endDate: "2026-12-01" });
    expect(data.overall.meanObservedSpeedKt).toBe(6);
  });

  it("measures direction across north the short way", async () => {
    stubMetars("LLBG,2026-12-01 05:50,350,10", "LLBG,2026-12-01 06:50,20,10");
    stubForecast(["2026-12-01T06:00", 10, 10], ["2026-12-01T07:00", 10, 340]);
    const { overall } = await run({ startDate: "2026-12-01", endDate: "2026-12-01" });
    expect(overall).toMatchObject({ directionBiasDeg: -10, directionMeanAbsoluteErrorDeg: 30 });
  });

  it("leaves calm, variable and light winds out of the direction, not out of the speed", async () => {
    stubMetars(
      "LLBG,2026-12-01 05:50,0.00,0.00",
      "LLBG,2026-12-01 06:50,M,7.00",
      "LLBG,2026-12-01 07:50,100.00,4.00",
    );
    stubForecast(
      ["2026-12-01T06:00", 6, 90],
      ["2026-12-01T07:00", 6, 90],
      ["2026-12-01T08:00", 6, 90],
    );
    const period = { startDate: "2026-12-01", endDate: "2026-12-01" };
    const { overall } = await run(period);
    expect(overall).toMatchObject({
      sampleCount: 3,
      directionSampleCount: 0,
      hasFewDirectionSamples: true,
      directionBiasDeg: null,
      directionMeanAbsoluteErrorDeg: null,
    });
    const lighter = await run({ ...period, minDirectionWindKt: 4 });
    expect(lighter.overall.directionSampleCount).toBe(1);
  });

  it("counts the hours it could not compare", async () => {
    stubMetars(
      "LLBG,2026-12-01 05:50,100,6",
      "LLBG,2026-12-01 06:50,100,M",
      "LLBG,2026-12-01 07:50,100,6",
    );
    stubForecast(
      ["2026-12-01T06:00", 6, 90],
      ["2026-12-01T07:00", 6, 90],
      ["2026-12-01T08:00", null, null],
    );
    expect(await run({ startDate: "2026-12-01", endDate: "2026-12-01" })).toMatchObject({
      hoursInPeriod: 3,
      hoursWithoutForecast: 1,
      hoursWithoutMetar: 1,
      overall: { sampleCount: 1 },
    });
  });

  it("asks for the two years up to yesterday by default, and only once", async () => {
    stubMetars("LLBG,2026-12-01 05:50,100,6");
    const calls = stubForecast(["2026-12-01T06:00", 6, 90]);
    expect(await run({})).toMatchObject({ startDate: "2024-12-29", endDate: "2026-12-28" });
    await run({ minSampleCount: 5 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("start_date=2024-12-29&end_date=2026-12-28");
    expect(archive).toHaveBeenCalledTimes(1);
    const url = new URL(archive.mock.calls[0]?.[0] ?? "");
    expect(url.searchParams.get("sts")).toBe("2024-12-29T00:00:00Z");
    expect(url.searchParams.get("ets")).toBe("2026-12-29T00:00:00Z");
    expect(url.searchParams.get("report_type")).toBe("3");
  });

  it.each([
    [{ endDate: "2026-12-29" }, "not over yet"],
    [{ startDate: "2026-12-10", endDate: "2026-12-01" }, "is after endDate"],
    [{ startDate: "2023-12-28", endDate: "2026-12-28" }, "more than 3 years"],
    [{ icao: "ZZZZ" }, "not in the bundled airport database"],
  ])("refuses %o before any request", async (input, message) => {
    await expect(run(input)).rejects.toThrow(message);
    expect(archive).not.toHaveBeenCalled();
  });

  it("accepts exactly three years", async () => {
    stubMetars("LLBG,2026-12-01 05:50,100,6");
    stubForecast(["2026-12-01T06:00", 6, 90]);
    expect(await run({ startDate: "2023-12-29" })).toMatchObject({ startDate: "2023-12-29" });
  });

  it("rejects a date that is not YYYY-MM-DD", async () => {
    const result = await calculateForecastAccuracyTool.execute({
      icao: "LLBG",
      startDate: "1/2/26",
    });
    expect(result).toMatchObject({ success: false, error: expect.stringContaining("startDate") });
  });

  it("says that an airport has no METARs, without asking for the forecast", async () => {
    stubMetars();
    const calls = stubForecast();
    await expect(run({})).rejects.toThrow("has no METAR wind for LLBG");
    expect(calls).toHaveLength(0);
  });

  it("says when the forecast archive does not reach back that far", async () => {
    stubMetars("LLBG,2023-12-30 05:50,100,6");
    stubForecast(["2023-12-30T06:00", null, null]);
    await expect(run({ startDate: "2023-12-30", endDate: "2023-12-30" })).rejects.toThrow(
      "starts in January 2024",
    );
  });

  it("reports an unreachable METAR archive and does not remember the failure", async () => {
    archive.mockRejectedValue(new Error("no connection in 8 attempts (no answer within 2 s)"));
    await expect(run({})).rejects.toThrow(
      /could not be read: no connection in 8 attempts.*try again later/,
    );
    stubMetars("LLBG,2026-12-01 05:50,100,6");
    stubForecast(["2026-12-01T06:00", 6, 90]);
    expect((await run({})).overall.sampleCount).toBe(1);
  });

  it("does not take an error page for an airport without METARs", async () => {
    archive.mockImplementation(async () => new Response("ERROR: server over capacity"));
    await expect(run({})).rejects.toThrow("unexpected answer: ERROR: server over capacity");
  });

  it("fails when the forecast archive fails", async () => {
    stubMetars("LLBG,2026-12-01 05:50,100,6");
    stubFetch({
      "previous-runs-api.open-meteo.com": { status: 400, body: { reason: "bad date" } },
    });
    await expect(run({})).rejects.toThrow("Open-Meteo answered HTTP 400");
  });
});
