// Worst values across every location and hour of a forecast, each with where and when it occurs.

import type { LocationForecast } from "./logic";
import { weatherHazard, type WeatherHazard } from "./wmo";

export interface Extreme {
  value: number;
  label: string;
  timeUtc: string;
}

export interface HazardOccurrence {
  hazard: WeatherHazard;
  weather: string;
  label: string;
  firstTimeUtc: string;
  hours: number;
}

export interface ForecastSummary {
  maxWindSpeedKt: Extreme | null;
  maxWindGustKt: Extreme | null;
  minVisibilitySm: Extreme | null;
  maxPrecipitationMm: Extreme | null;
  minFreezingLevelFt: Extreme | null;
  /** Thunderstorm, freezing precipitation, fog or snow in the forecast, per location (WMO code groups). */
  weatherHazards: HazardOccurrence[];
}

type NumericField =
  "windSpeedKt" | "windGustKt" | "visibilitySm" | "precipitationMm" | "freezingLevelFt";

function extreme(
  locations: LocationForecast[],
  field: NumericField,
  pick: "max" | "min",
): Extreme | null {
  let best: Extreme | null = null;
  for (const location of locations) {
    for (const hour of location.hours) {
      const value = hour[field];
      if (value === null) continue;
      const isBetter = best === null || (pick === "max" ? value > best.value : value < best.value);
      if (isBetter) best = { value, label: location.label, timeUtc: hour.timeUtc };
    }
  }
  return best;
}

function hazards(locations: LocationForecast[]): HazardOccurrence[] {
  const found = new Map<string, HazardOccurrence>();
  for (const location of locations) {
    for (const hour of location.hours) {
      const hazard = weatherHazard(hour.weatherCode);
      if (!hazard) continue;
      const key = `${location.label}|${hazard}`;
      const existing = found.get(key);
      if (existing) existing.hours += 1;
      else
        found.set(key, {
          hazard,
          weather: hour.weather ?? hazard,
          label: location.label,
          firstTimeUtc: hour.timeUtc,
          hours: 1,
        });
    }
  }
  return [...found.values()];
}

export function summarizeForecast(locations: LocationForecast[]): ForecastSummary {
  return {
    maxWindSpeedKt: extreme(locations, "windSpeedKt", "max"),
    maxWindGustKt: extreme(locations, "windGustKt", "max"),
    minVisibilitySm: extreme(locations, "visibilitySm", "min"),
    maxPrecipitationMm: extreme(locations, "precipitationMm", "max"),
    minFreezingLevelFt: extreme(locations, "freezingLevelFt", "min"),
    weatherHazards: hazards(locations),
  };
}
