// The briefing's weather charts, when the caller passed none: the SIGWX chart for each area the flight
// touches (EUR, Middle East) and the WAFS wind/temperature chart nearest the cruise level (WAFC London
// for Europe, NOAA AWC area C when the flight touches the Middle East), fetched from
// the allowlisted chart hosts and embedded. A stale or unreachable chart is shown as a link with why.

import { fetchChartImage } from "../../../utils/weather/chart-image";
import {
  sigwxCandidates,
  staleChartReason,
  type SigwxChart,
} from "../../weather/shared/sigwx-charts";
import { chartsHtml, type RenderedChart } from "../../weather/generate-weather-charts/html";
import { AWC_WIND_FLIGHT_LEVELS, expectedAwcWindChart } from "../../weather/shared/awc-wind-charts";
import { windsAloftChart } from "../../weather/shared/ippc-wind-charts";
import { nearestLevel } from "../../weather/shared/wind-chart-areas";
import type { FlightInput } from "../shared/flight-schema";

type ChartArea = "eur" | "middle_east";

export interface BriefingCharts {
  formattedHtml: string;
  charts: { title: string; url: string; isEmbedded: boolean; note: string | null }[];
  notes: string[];
}

/** SIGWX areas for the flight's airports by ICAO region: Europe (B, E, L, U), Middle East (H, O, LL, LC). */
export function chartAreas(flight: FlightInput): ChartArea[] {
  const icaos = [flight.departureIcao, flight.destinationIcao].filter((icao) => icao !== "ZZZZ");
  const areas = new Set<ChartArea>();
  for (const icao of icaos) {
    if (/^[BELU]/.test(icao)) areas.add("eur");
    if (/^(H|O|LL|LC)/.test(icao)) areas.add("middle_east");
  }
  return [...areas];
}

async function rendered(
  chart: { title: string; url: string; validTime?: string; source: string; description?: string },
  now: Date,
): Promise<RenderedChart> {
  const image = await fetchChartImage(chart.url);
  const stale = image.isEmbedded ? staleChartReason(image.lastModifiedUtc, now) : image.reason;
  return image.isEmbedded && stale === null
    ? { ...chart, imageSrc: image.src, note: null }
    : { ...chart, imageSrc: null, note: stale };
}

const sigwxTitle = (chart: SigwxChart) => `SIGWX ${chart.levels} ${chart.area}`;

/** The first SIGWX candidate that loads and is current; the last one tried (with why) otherwise. */
async function sigwxChart(area: ChartArea, time: Date, now: Date): Promise<RenderedChart | null> {
  let last: RenderedChart | null = null;
  for (const candidate of sigwxCandidates(area, time)) {
    last = await rendered(
      {
        title: sigwxTitle(candidate),
        url: candidate.url,
        validTime: candidate.slotUtc ? `${candidate.slotUtc} UTC` : undefined,
        source: candidate.issuer,
      },
      now,
    );
    if (last.imageSrc) return last;
  }
  return last;
}

const levelText = (level: number) => `FL${String(level).padStart(3, "0")}`;

/** WAFC London's EUR/NAT chart for Europe; NOAA AWC area C when the flight touches the Middle East. */
async function windChart(
  flightLevel: number,
  areas: ChartArea[],
  times: { time: Date; now: Date },
) {
  if (areas.includes("middle_east")) {
    const level = nearestLevel(AWC_WIND_FLIGHT_LEVELS, flightLevel);
    const { url, validUtc } = expectedAwcWindChart("c", level, times);
    return rendered(
      {
        title: `Wind and temperature ${levelText(level)}, WAFS area C`,
        url,
        validTime: validUtc.toISOString().replace(".000Z", "Z"),
        source: "WAFC Washington via NOAA AWC",
        description: "Read the chart's printed valid time.",
      },
      times.now,
    );
  }
  const chart = windsAloftChart(flightLevel, times.time);
  if (!chart) return null;
  return rendered(
    {
      title: `Wind and temperature ${levelText(chart.chartFlightLevel)}`,
      url: chart.url,
      validTime: `${chart.slotUtc} UTC`,
      source: chart.source,
      description: chart.note,
    },
    times.now,
  );
}

/** Charts for the flight; throws when no chart is published for its region. */
export async function briefingCharts(
  flight: FlightInput,
  options: { time: Date; flightLevel: number | null; now: Date },
): Promise<BriefingCharts> {
  const { time, flightLevel, now } = options;
  const areas = chartAreas(flight);
  if (areas.length === 0)
    throw new Error("charts are published for Europe and the Middle East only");
  const wanted = [
    ...areas.map((area) => sigwxChart(area, time, now)),
    flightLevel === null ? Promise.resolve(null) : windChart(flightLevel, areas, { time, now }),
  ];
  const charts = (await Promise.all(wanted)).filter(
    (chart): chart is RenderedChart => chart !== null,
  );
  const notes = charts
    .filter((chart) => !chart.imageSrc)
    .map((chart) => `${chart.title} not embedded: ${chart.note ?? "unavailable"}.`);
  return {
    formattedHtml: chartsHtml(charts),
    charts: charts.map(({ title, url, imageSrc, note }) => ({
      title,
      url,
      isEmbedded: imageSrc !== null,
      note,
    })),
    notes,
  };
}
