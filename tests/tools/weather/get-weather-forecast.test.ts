import { afterEach, describe, expect, it, vi } from "vitest";

import { getWeatherForecastTool } from "../../../src/tools/weather";
import { getWeatherForecast } from "../../../src/tools/weather/get-weather-forecast/logic";
import { stubFetch } from "../../helpers/stub-fetch";

afterEach(() => vi.unstubAllGlobals());

const hours = ["2026-12-08T12:00", "2026-12-08T13:00"];
const series = (first: number | null, second: number | null) => [first, second];
const forecastLocation = (overrides: Record<string, (number | null)[]> = {}) => ({
  elevation: 36,
  hourly: {
    time: hours,
    temperature_2m: series(14.2, 13.8),
    dew_point_2m: series(8.1, 8.4),
    weather_code: series(3, 61),
    wind_speed_10m: series(12.4, 15.6),
    wind_direction_10m: series(260, 270),
    wind_gusts_10m: series(22.1, 28.9),
    visibility: series(24140, 4828),
    cloud_cover_low: series(40, 80),
    cloud_cover_mid: series(10, 50),
    cloud_cover_high: series(0, 0),
    precipitation: series(0, 1.24),
    pressure_msl: series(1018.3, 1017.6),
    freezing_level_height: series(1840, 1810),
    ...overrides,
  },
});

const now = new Date("2026-12-08T12:20:00Z");

describe("get_weather_forecast", () => {
  it("returns hourly values per location in aviation units, with a worst-case summary", async () => {
    const calls = stubFetch({
      "/v1/forecast": {
        status: 200,
        body: [
          forecastLocation(),
          forecastLocation({ weather_code: series(95, 2), wind_gusts_10m: series(35, 20) }),
        ],
      },
    });
    const data = await getWeatherForecast(
      {
        locations: [{ icao: "LLBG" }, { latitude: 35, longitude: 33, name: "Cyprus" }],
        endUtc: "2026-12-08T13:00:00Z",
      },
      now,
    );
    const url = new URL(calls[0] ?? "");
    expect(url.searchParams.get("latitude")?.split(",")).toHaveLength(2);
    expect(url.searchParams.get("start_hour")).toBe("2026-12-08T12:00");
    expect(url.searchParams.get("end_hour")).toBe("2026-12-08T13:00");
    expect(url.searchParams.get("wind_speed_unit")).toBe("kn");
    expect(data.locations.map((location) => location.label)).toEqual(["LLBG", "Cyprus"]);
    expect(data.locations[0]?.latitude).toBeCloseTo(32.01, 1);
    expect(data.locations[0]?.modelElevationFt).toBe(118);
    expect(data.locations[0]?.hours[1]).toEqual({
      timeUtc: "2026-12-08T13:00:00Z",
      temperatureC: 13.8,
      dewpointC: 8.4,
      windDirectionDeg: 270,
      windSpeedKt: 16,
      windGustKt: 29,
      visibilitySm: 3,
      cloudCoverLowPct: 80,
      cloudCoverMidPct: 50,
      cloudCoverHighPct: 0,
      precipitationMm: 1.2,
      pressureMslHpa: 1018,
      freezingLevelFt: 5900,
      weatherCode: 61,
      weather: "Slight rain",
    });
    expect(data.summary.maxWindGustKt).toEqual({
      value: 35,
      label: "Cyprus",
      timeUtc: "2026-12-08T12:00:00Z",
    });
    expect(data.summary.minVisibilitySm?.value).toBe(3);
    expect(data.summary.weatherHazards).toEqual([
      {
        hazard: "thunderstorm",
        weather: "Thunderstorm",
        label: "Cyprus",
        firstTimeUtc: "2026-12-08T12:00:00Z",
        hours: 1,
      },
    ]);
  });

  it("defaults to the next 6 hours and keeps missing values as null", async () => {
    const calls = stubFetch({
      "/v1/forecast": { status: 200, body: forecastLocation({ visibility: series(null, null) }) },
    });
    const data = await getWeatherForecast({ locations: [{ latitude: 32, longitude: 34.9 }] }, now);
    expect(data.startUtc).toBe("2026-12-08T12:00:00.000Z");
    expect(data.endUtc).toBe("2026-12-08T18:00:00.000Z");
    expect(new URL(calls[0] ?? "").searchParams.get("end_hour")).toBe("2026-12-08T18:00");
    expect(data.locations[0]?.label).toBe("point 1");
    expect(data.locations[0]?.hours[0]?.visibilitySm).toBeNull();
    expect(data.summary.minVisibilitySm).toBeNull();
  });

  it("refuses windows over 48 hours, reversed windows and unknown airports", async () => {
    stubFetch({});
    await expect(
      getWeatherForecast(
        {
          locations: [{ icao: "LLBG" }],
          startUtc: "2026-12-08T12:00:00Z",
          endUtc: "2026-12-11T12:00:00Z",
        },
        now,
      ),
    ).rejects.toThrow("maximum is 48 h");
    await expect(
      getWeatherForecast(
        {
          locations: [{ icao: "LLBG" }],
          startUtc: "2026-12-08T12:00:00Z",
          endUtc: "2026-12-08T10:00:00Z",
        },
        now,
      ),
    ).rejects.toThrow("after startUtc");
    await expect(getWeatherForecast({ locations: [{ icao: "QQQQ" }] }, now)).rejects.toThrow(
      "Unknown airport QQQQ",
    );
  });

  it("reports an upstream failure", async () => {
    stubFetch({ "/v1/forecast": { status: 502 } });
    const result = await getWeatherForecastTool.execute({
      locations: [{ latitude: 32, longitude: 34.9 }],
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("Open-Meteo answered HTTP 502");
  });

  it("wants either an icao or a latitude/longitude pair per location", async () => {
    const both = await getWeatherForecastTool.execute({
      locations: [{ icao: "LLBG", latitude: 32, longitude: 34 }],
    });
    expect(both.success).toBe(false);
    const half = await getWeatherForecastTool.execute({ locations: [{ latitude: 32 }] });
    expect(half.success).toBe(false);
    if (!half.success) expect(half.error).toContain("either icao, or both latitude and longitude");
  });
});
