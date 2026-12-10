import { isaTemperatureC } from "../../../utils/atmosphere";
import { round } from "../../../utils/geodesy";
import type { WindsAloftChart } from "../shared/ippc-wind-charts";
import { referenceWindChart } from "../shared/reference-wind-chart";
import { bracketFlightLevel, fromComponents, interpolateLevels } from "./interpolate";
import { openMeteoHour } from "../../../utils/weather/open-meteo";
import { fetchLevelWinds } from "./open-meteo";
import type { GetWindsAloftInput } from "./schema";

export const WINDS_ALOFT_SOURCE = "NOAA GFS via Open-Meteo (open-meteo.com, CC BY 4.0)";
const MAX_HOURS_AHEAD = 16 * 24;
const MAX_HOURS_BEHIND = 24;
const MS_PER_HOUR = 3_600_000;

export interface PointWind {
  latitude: number;
  longitude: number;
  identifier: string | null;
  windDirectionDeg: number;
  windSpeedKt: number;
  temperatureC: number;
  /** Temperature minus the ISA temperature at the flight level. */
  isaDeviationC: number;
}

export interface WindsAloftResult {
  flightLevel: number;
  forecastHourUtc: string;
  points: PointWind[];
  summary: {
    /** Vector mean of the point winds. */
    meanWindDirectionDeg: number;
    meanWindSpeedKt: number;
    maxWindSpeedKt: number;
    meanTemperatureC: number;
    meanIsaDeviationC: number;
  };
  /** Official chart for reference (not read by this tool); null when no chart is published. */
  chart: WindsAloftChart | null;
  method: string;
  source: string;
}

function forecastHour(timeUtc: string | undefined, now: Date): Date {
  const time = timeUtc ? new Date(timeUtc) : now;
  const hoursAhead = (time.getTime() - now.getTime()) / MS_PER_HOUR;
  if (hoursAhead > MAX_HOURS_AHEAD || hoursAhead < -MAX_HOURS_BEHIND) {
    throw new Error(
      `timeUtc must be between 24 hours ago and 16 days ahead (GFS forecast range); got ${time.toISOString()}.`,
    );
  }
  return new Date(Math.round(time.getTime() / MS_PER_HOUR) * MS_PER_HOUR);
}

function summarize(
  points: PointWind[],
  vectors: { u: number; v: number }[],
): WindsAloftResult["summary"] {
  const count = points.length;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / count;
  const meanVector = fromComponents(
    mean(vectors.map((vector) => vector.u)),
    mean(vectors.map((vector) => vector.v)),
  );
  return {
    meanWindDirectionDeg: meanVector.directionDeg,
    meanWindSpeedKt: round(meanVector.speedKt),
    maxWindSpeedKt: Math.max(...points.map((point) => point.windSpeedKt)),
    meanTemperatureC: round(mean(points.map((point) => point.temperatureC)), 1),
    meanIsaDeviationC: round(mean(points.map((point) => point.isaDeviationC)), 1),
  };
}

/** GFS wind and temperature at a flight level for each point, interpolated between pressure levels. */
export async function getWindsAloft(
  input: GetWindsAloftInput,
  now = new Date(),
): Promise<WindsAloftResult> {
  const hour = forecastHour(input.timeUtc, now);
  const bracket = bracketFlightLevel(input.flightLevel);
  const levelWinds = await fetchLevelWinds({
    points: input.points,
    levels: [bracket.lowerHpa, bracket.upperHpa],
    hour: openMeteoHour(hour),
  });
  const isaC = isaTemperatureC(input.flightLevel * 100);
  const interpolated = levelWinds.map(({ lower, upper }) =>
    interpolateLevels(lower, upper, bracket.weight),
  );
  const points = input.points.map((point, index): PointWind => {
    const wind = interpolated[index] ?? { directionDeg: 0, speedKt: 0, temperatureC: isaC };
    return {
      latitude: point.latitude,
      longitude: point.longitude,
      identifier: point.identifier ?? null,
      windDirectionDeg: wind.directionDeg,
      windSpeedKt: round(wind.speedKt),
      temperatureC: round(wind.temperatureC, 1),
      isaDeviationC: round(wind.temperatureC - isaC, 1),
    };
  });
  return {
    flightLevel: input.flightLevel,
    forecastHourUtc: hour.toISOString(),
    points,
    summary: summarize(points, interpolated),
    chart: referenceWindChart(input.points, input.flightLevel, { time: hour, now: new Date() }),
    method:
      `FL${String(input.flightLevel)} = ${String(round(bracket.targetHpa, 1))} hPa (ICAO standard atmosphere); ` +
      `interpolated in ln(pressure) between the ${String(bracket.lowerHpa)} and ${String(bracket.upperHpa)} hPa model levels.`,
    source: WINDS_ALOFT_SOURCE,
  };
}
