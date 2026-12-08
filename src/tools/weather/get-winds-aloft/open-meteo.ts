// GFS pressure-level wind and temperature from Open-Meteo (https://open-meteo.com/en/docs/gfs-api).

import type { GeoPoint } from "../../../utils/geodesy";
import { fetchHourly, hourlyValue, type HourlyLocation } from "../../../utils/weather/open-meteo";
import type { LevelWind } from "./interpolate";

const variables = (level: number) => [
  `wind_speed_${String(level)}hPa`,
  `wind_direction_${String(level)}hPa`,
  `temperature_${String(level)}hPa`,
];

function readLevel(location: HourlyLocation, level: number): LevelWind {
  const [speedKt, directionDeg, temperatureC] = variables(level).map((name) => {
    const value = hourlyValue(location, name, 0);
    if (value === null) throw new Error(`Open-Meteo returned no ${name} for that hour`);
    return value;
  });
  return {
    speedKt: speedKt ?? 0,
    directionDeg: directionDeg ?? 0,
    temperatureC: temperatureC ?? 0,
  };
}

/** Wind and temperature at two pressure levels for each point, at one hour. One request for all points. */
export async function fetchLevelWinds(params: {
  points: readonly GeoPoint[];
  levels: readonly [number, number];
  hour: string;
}): Promise<{ lower: LevelWind; upper: LevelWind }[]> {
  const locations = await fetchHourly({
    endpoint: "gfs",
    points: params.points,
    variables: params.levels.flatMap(variables),
    startHour: params.hour,
    endHour: params.hour,
  });
  return locations.map((location) => ({
    lower: readLevel(location, params.levels[0]),
    upper: readLevel(location, params.levels[1]),
  }));
}
