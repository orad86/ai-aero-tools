// WMO weather interpretation codes (WMO Code Table 4677) as used by Open-Meteo's weather_code,
// with Open-Meteo's descriptions (https://open-meteo.com/en/docs, "WMO Weather interpretation codes").

const DESCRIPTIONS: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snow fall",
  73: "Moderate snow fall",
  75: "Heavy snow fall",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

export type WeatherHazard = "thunderstorm" | "freezing_precipitation" | "fog" | "snow";

const HAZARDS: [WeatherHazard, readonly number[]][] = [
  ["thunderstorm", [95, 96, 99]],
  ["freezing_precipitation", [56, 57, 66, 67]],
  ["fog", [45, 48]],
  ["snow", [71, 73, 75, 77, 85, 86]],
];

export function describeWeatherCode(code: number | null): string | null {
  return code === null ? null : (DESCRIPTIONS[code] ?? `WMO code ${String(code)}`);
}

/** The hazard group a code belongs to, or null. */
export function weatherHazard(code: number | null): WeatherHazard | null {
  if (code === null) return null;
  return HAZARDS.find(([, codes]) => codes.includes(code))?.[0] ?? null;
}
