// The wind/temperature chart to point to for a set of points (a link, not downloaded): WAFC London's
// when every point is on it, otherwise the NOAA AWC WAFS area that holds them.

import { AWC_WIND_FLIGHT_LEVELS, expectedAwcWindChart } from "./awc-wind-charts";
import { windsAloftChart, type WindsAloftChart } from "./ippc-wind-charts";
import { chooseWindChartSource, nearestLevel, type LatLon } from "./wind-chart-areas";

/** The chart for the points near `flightLevel` and `time`, or null when no chart holds every point. */
export function referenceWindChart(
  points: readonly LatLon[],
  flightLevel: number,
  times: { time: Date; now: Date },
): WindsAloftChart | null {
  let choice;
  try {
    choice = chooseWindChartSource(points, undefined);
  } catch {
    return null;
  }
  if (choice.source === "ippc") return windsAloftChart(flightLevel, times.time);
  const level = nearestLevel(AWC_WIND_FLIGHT_LEVELS, flightLevel);
  const { url, run, validUtc } = expectedAwcWindChart(choice.area, level, times);
  return {
    url,
    chartFlightLevel: level,
    slotUtc: String(validUtc.getUTCHours()).padStart(2, "0"),
    source: "WAFC Washington via NOAA AWC",
    note: `WAFS area ${choice.area.toUpperCase()} forecast valid ${validUtc.toISOString()} from the ${run.toISOString()} run; read the chart's printed valid time.`,
  };
}
