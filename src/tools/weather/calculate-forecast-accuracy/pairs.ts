// Puts each hour's day-ahead forecast next to the METAR nearest to that hour.

import { hourlyValue, type HourlyLocation } from "../../../utils/weather/open-meteo";
import type { ObservedWind } from "../../../utils/weather/metar-archive";

const MS_PER_HOUR = 3_600_000;

export interface WindPair {
  timeMs: number;
  forecastSpeedKt: number;
  forecastDirectionDeg: number | null;
  observedSpeedKt: number;
  observedDirectionDeg: number | null;
}

export interface PairedWinds {
  pairs: WindPair[];
  hoursInPeriod: number;
  hoursWithoutForecast: number;
  hoursWithoutMetar: number;
}

/** The METAR nearest to each full hour: a 05:50 report stands for 06:00. */
function nearestToEachHour(winds: readonly ObservedWind[]): Map<number, ObservedWind> {
  const byHour = new Map<number, ObservedWind>();
  for (const wind of winds) {
    const hourMs = Math.round(wind.timeMs / MS_PER_HOUR) * MS_PER_HOUR;
    const held = byHour.get(hourMs);
    if (!held || Math.abs(wind.timeMs - hourMs) < Math.abs(held.timeMs - hourMs)) {
      byHour.set(hourMs, wind);
    }
  }
  return byHour;
}

export function pairWinds(
  forecast: HourlyLocation,
  observed: readonly ObservedWind[],
): PairedWinds {
  const observedByHour = nearestToEachHour(observed);
  const result: PairedWinds = {
    pairs: [],
    hoursInPeriod: forecast.hourly.time.length,
    hoursWithoutForecast: 0,
    hoursWithoutMetar: 0,
  };
  forecast.hourly.time.forEach((time, index) => {
    const timeMs = Date.parse(`${time}:00Z`);
    const forecastSpeedKt = hourlyValue(forecast, "wind_speed_10m", index);
    const wind = observedByHour.get(timeMs);
    if (forecastSpeedKt === null) result.hoursWithoutForecast++;
    if (!wind) result.hoursWithoutMetar++;
    if (forecastSpeedKt === null || !wind) return;
    result.pairs.push({
      timeMs,
      forecastSpeedKt,
      forecastDirectionDeg: hourlyValue(forecast, "wind_direction_10m", index),
      observedSpeedKt: wind.speedKt,
      observedDirectionDeg: wind.directionDeg,
    });
  });
  return result;
}
