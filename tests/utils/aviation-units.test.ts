import { describe, it, expect } from "vitest";
import { convertOpenMeteoHourlyRowToAviation } from "../../src/utils/aviation-units";

describe("convertOpenMeteoHourlyRowToAviation", () => {
  // ── Happy path: full row ───────────────────────────────────

  it("converts a complete Open-Meteo row to aviation units", () => {
    const row = {
      time: "2026-04-07T12:00",
      weather_code: 3,
      temperature_2m: 15.5,
      wind_speed_10m: 18.52, // 18.52 km/h = 10 kt
      wind_gusts_10m: 37.04, // 37.04 km/h = 20 kt
      wind_direction_10m: 270,
      visibility: 16093.4, // 16093.4 m = 10 SM
      pressure_msl: 1013.25, // 1013.25 hPa = 29.92 inHg
      surface_pressure: 1010,
      precipitation: 2.54, // 2.54 mm = 0.1 in
      freezing_level_height: 3048, // 3048 m = 10000 ft
      cloud_cover: 75,
      cloud_cover_low: 25,
      cloud_cover_mid: 50,
      cloud_cover_high: 0,
      temperature_850hPa: 5.2,
      temperature_700hPa: -2.3,
      relative_humidity_850hPa: 80,
      relative_humidity_700hPa: 45,
      wind_speed_850hPa: 55.56, // ~30 kt
      wind_direction_850hPa: 300,
      wind_speed_700hPa: 74.08, // ~40 kt
      wind_direction_700hPa: 310,
    };

    const result = convertOpenMeteoHourlyRowToAviation(row);

    expect(result.timeUtc).toBe("2026-04-07T12:00");
    expect(result.weather_code).toBe(3);
    expect(result.temperature_c).toBe(15.5);
    expect(result.wind_speed_kt).toBe(10);
    expect(result.wind_gust_kt).toBe(20);
    expect(result.wind_dir_deg).toBe(270);
    expect(result.visibility_sm).toBe(10);
    expect(result.pressure_inhg).toBeCloseTo(29.92, 1);
    expect(result.precipitation_in).toBe(0.1);
    expect(result.freezing_level_ft).toBe(10000);
    expect(result.cloud_cover_pct).toBe(75);
    expect(result.cloud_cover_low_pct).toBe(25);
    expect(result.cloud_cover_mid_pct).toBe(50);
    expect(result.cloud_cover_high_pct).toBe(0);
    expect(result.temperature_850hPa_c).toBe(5.2);
    expect(result.temperature_700hPa_c).toBe(-2.3);
    expect(result.relative_humidity_850hPa_pct).toBe(80);
    expect(result.relative_humidity_700hPa_pct).toBe(45);
    expect(result.wind_speed_850hPa_kt).toBeCloseTo(30, 0);
    expect(result.wind_dir_850hPa_deg).toBe(300);
    expect(result.wind_speed_700hPa_kt).toBeCloseTo(40, 0);
    expect(result.wind_dir_700hPa_deg).toBe(310);
  });

  // ── Minimal row: only required field ───────────────────────

  it("returns only timeUtc when row has no weather fields", () => {
    const result = convertOpenMeteoHourlyRowToAviation({ time: "2026-01-01T00:00" });

    expect(result.timeUtc).toBe("2026-01-01T00:00");
    expect(result.temperature_c).toBeUndefined();
    expect(result.wind_speed_kt).toBeUndefined();
    expect(result.visibility_sm).toBeUndefined();
    expect(result.pressure_inhg).toBeUndefined();
  });

  // ── timeUtc resolution ─────────────────────────────────────

  it("prefers timeUtc over time when both present", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      timeUtc: "preferred",
      time: "fallback",
    });
    expect(result.timeUtc).toBe("preferred");
  });

  it("falls back to time when timeUtc is absent", () => {
    const result = convertOpenMeteoHourlyRowToAviation({ time: "fallback" });
    expect(result.timeUtc).toBe("fallback");
  });

  it("uses empty string when neither timeUtc nor time is present", () => {
    const result = convertOpenMeteoHourlyRowToAviation({});
    expect(result.timeUtc).toBe("");
  });

  // ── Invalid / non-finite values are skipped ────────────────

  it("skips NaN values", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      time: "t",
      temperature_2m: NaN,
      wind_speed_10m: NaN,
    });
    expect(result.temperature_c).toBeUndefined();
    expect(result.wind_speed_kt).toBeUndefined();
  });

  it("skips Infinity values", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      time: "t",
      temperature_2m: Infinity,
      pressure_msl: -Infinity,
    });
    expect(result.temperature_c).toBeUndefined();
    expect(result.pressure_inhg).toBeUndefined();
  });

  it("skips string values where numbers are expected", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      time: "t",
      temperature_2m: "warm" as any,
      wind_speed_10m: "fast" as any,
    });
    expect(result.temperature_c).toBeUndefined();
    expect(result.wind_speed_kt).toBeUndefined();
  });

  it("skips null and undefined numeric fields", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      time: "t",
      temperature_2m: null,
      wind_speed_10m: undefined,
    });
    expect(result.temperature_c).toBeUndefined();
    expect(result.wind_speed_kt).toBeUndefined();
  });

  // ── Edge case: zero values are valid ───────────────────────

  it("keeps zero as a valid numeric value", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      time: "t",
      temperature_2m: 0,
      wind_speed_10m: 0,
      cloud_cover: 0,
      precipitation: 0,
    });
    expect(result.temperature_c).toBe(0);
    expect(result.wind_speed_kt).toBe(0);
    expect(result.cloud_cover_pct).toBe(0);
    expect(result.precipitation_in).toBe(0);
  });

  // ── Rounding precision ─────────────────────────────────────

  it("rounds temperature to 1 decimal", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      time: "t",
      temperature_2m: 15.555,
    });
    expect(result.temperature_c).toBe(15.6);
  });

  it("rounds pressure to 2 decimals", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      time: "t",
      pressure_msl: 1013.25,
    });
    // 1013.25 * 0.0295299830714 = 29.9212...
    expect(result.pressure_inhg).toBe(29.92);
  });

  it("rounds wind direction to integer", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      time: "t",
      wind_direction_10m: 270.7,
    });
    expect(result.wind_dir_deg).toBe(271);
  });

  // ── weather_code passthrough ───────────────────────────────

  it("passes weather_code through without conversion", () => {
    const result = convertOpenMeteoHourlyRowToAviation({
      time: "t",
      weather_code: 95,
    });
    expect(result.weather_code).toBe(95);
  });

  it("omits weather_code when not present", () => {
    const result = convertOpenMeteoHourlyRowToAviation({ time: "t" });
    expect(result).not.toHaveProperty("weather_code");
  });
});
