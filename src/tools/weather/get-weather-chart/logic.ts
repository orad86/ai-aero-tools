// get_weather_chart: fetches SIGWX or wind/temperature charts and returns them as images for the
// calling model to read, with what each chart is, where it came from and which time it is valid for.

import type { ToolImage } from "../../../types/tool-output";
import { fetchChartImage } from "../../../utils/weather/chart-image";
import { addHours, AWC_WIND_FLIGHT_LEVELS, loadAwcWindChart } from "../shared/awc-wind-charts";
import { IPPC_WIND_FLIGHT_LEVELS, windsAloftChart } from "../shared/ippc-wind-charts";
import {
  firstAvailableSigwxChart,
  sigwxAreaFor,
  sigwxCandidates,
  sigwxReadingGuide,
  staleChartReason,
  type LoadedChartImage,
} from "../shared/sigwx-charts";
import { chooseWindChartSource, nearestLevel, type AwcWindArea } from "../shared/wind-chart-areas";
import type { ChartPoint, GetWeatherChartInput } from "./schema";

/** Raw image bytes one response may carry: base64 adds a third, and hosted responses stop at 6 MB. */
export const MAX_TOTAL_IMAGE_BYTES = 3_500_000;

export interface ChartInfo {
  title: string;
  url: string;
  kind: "sigwx" | "winds_aloft";
  source: string;
  area: string;
  /** Chart level used (winds_aloft); null for SIGWX. */
  flightLevel: number | null;
  /** Level asked for, when the chart's level differs. */
  requestedFlightLevel: number | null;
  /** Model run the chart is based on, when known (AWC wind charts). */
  runUtc: string | null;
  /** Valid time the chart was chosen for; read the time printed on the chart to confirm it. */
  validUtc: string | null;
  lastModifiedUtc: string | null;
  isImageIncluded: boolean;
}

export interface WeatherChartResult {
  charts: ChartInfo[];
  /** The chart images, in the order of charts (only those with isImageIncluded). */
  images: ToolImage[];
  readingGuide: string;
  notes: string[];
}

interface Loaded {
  info: ChartInfo;
  image: LoadedChartImage;
}

const WIND_READING_GUIDE =
  "Read each chart image: first its printed level, valid time and the run it is based on. Wind barbs point " +
  "into the wind (the direction it blows from); a short feather is 5 kt, a long one 10 kt and a pennant 50 kt. " +
  "The numbers are temperatures in °C, negative unless marked + or positive (see each chart's legend). " +
  "Read the winds and temperatures along the route and note any jet core. Your reading is an interpretation, " +
  "not official data; get_winds_aloft gives forecast numbers per point.";

const routeText = (points: readonly ChartPoint[]) =>
  points.length === 0
    ? null
    : points
        .map(
          (point) =>
            `${point.identifier ?? "point"} (${point.latitude.toFixed(2)}, ${point.longitude.toFixed(2)})`,
        )
        .join(" - ");

const levelText = (level: number) => `FL${String(level).padStart(3, "0")}`;

async function loadSigwx(
  input: GetWeatherChartInput,
  times: { time: Date; now: Date },
  notes: string[],
): Promise<Loaded> {
  const { area, note } = sigwxAreaFor(input.chartArea, input.routePoints ?? []);
  if (note) notes.push(note);
  const loaded = await firstAvailableSigwxChart(sigwxCandidates(area, times.time), times.now);
  const { chart, image } = loaded;
  notes.push(...loaded.notes);
  return {
    info: {
      title: `SIGWX ${chart.levels} ${chart.area}`,
      url: chart.url,
      kind: "sigwx",
      source: chart.issuer,
      area: chart.area,
      flightLevel: null,
      requestedFlightLevel: null,
      runUtc: null,
      validUtc: chart.slotUtc ? `${chart.slotUtc}:00 UTC slot` : null,
      lastModifiedUtc: chart.lastModifiedUtc,
      isImageIncluded: false,
    },
    image,
  };
}

async function loadIppc(
  levels: { level: number; requested: number },
  times: { time: Date; now: Date },
): Promise<Loaded> {
  const { level, requested } = levels;
  const { time, now } = times;
  const chart = windsAloftChart(level, time);
  if (!chart) throw new Error(`No WAFC London chart is published for ${levelText(level)}.`);
  const image = await fetchChartImage(chart.url);
  const reason = image.isEmbedded ? staleChartReason(image.lastModifiedUtc, now) : image.reason;
  if (!image.isEmbedded || reason !== null)
    throw new Error(`${chart.url} not used: ${reason ?? "unknown"}`);
  return {
    info: {
      title: `Wind/temperature ${levelText(chart.chartFlightLevel)}, WAFC London EUR/NAT`,
      url: chart.url,
      kind: "winds_aloft",
      source: chart.source,
      area: "EUR/NAT",
      flightLevel: chart.chartFlightLevel,
      requestedFlightLevel: requested === chart.chartFlightLevel ? null : requested,
      runUtc: null,
      validUtc: `${chart.slotUtc}:00 UTC (fixed-time T+24 chart)`,
      lastModifiedUtc: image.lastModifiedUtc,
      isImageIncluded: false,
    },
    image,
  };
}

async function loadAwc(
  area: AwcWindArea,
  levels: { level: number; requested: number },
  context: { time: Date; now: Date; notes: string[] },
): Promise<Loaded> {
  const times = context;
  const { notes } = context;
  const { level, requested } = levels;
  const { image, run, hour, url } = await loadAwcWindChart(area, level, times);
  const valid = addHours(run, hour);
  const offsetHr = Math.abs(valid.getTime() - times.time.getTime()) / 3_600_000;
  if (offsetHr > 3)
    notes.push(
      `${levelText(level)}: the nearest AWC forecast is valid ${valid.toISOString()}, ${String(Math.round(offsetHr))} h from the time asked (charts run F06-F36 from the latest run).`,
    );
  return {
    info: {
      title: `Wind/temperature ${levelText(level)}, WAFS area ${area.toUpperCase()}`,
      url,
      kind: "winds_aloft",
      source: "WAFC Washington via NOAA AWC",
      area: area.toUpperCase(),
      flightLevel: level,
      requestedFlightLevel: requested === level ? null : requested,
      runUtc: run.toISOString(),
      validUtc: valid.toISOString(),
      lastModifiedUtc: image.lastModifiedUtc,
      isImageIncluded: false,
    },
    image,
  };
}

/** Each published level to load, once, with the first level asked that maps to it. */
function chartLevels(published: readonly number[], requested: readonly number[]) {
  const wanted = new Map<number, number>();
  for (const flightLevel of requested) {
    const level = nearestLevel(published, flightLevel);
    if (!wanted.has(level)) wanted.set(level, flightLevel);
  }
  return [...wanted].map(([level, asked]) => ({ level, requested: asked }));
}

async function loadWinds(
  input: GetWeatherChartInput,
  times: { time: Date; now: Date },
  notes: string[],
): Promise<Loaded[]> {
  const choice = chooseWindChartSource(input.routePoints ?? [], input.area);
  notes.push(`Wind chart source: ${choice.reason}.`);
  const published = choice.source === "ippc" ? IPPC_WIND_FLIGHT_LEVELS : AWC_WIND_FLIGHT_LEVELS;
  const loaded: Loaded[] = [];
  for (const levels of chartLevels(published, input.flightLevels ?? [])) {
    try {
      loaded.push(
        choice.source === "ippc"
          ? await loadIppc(levels, times)
          : await loadAwc(choice.area, levels, { ...times, notes }),
      );
    } catch (error) {
      notes.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (loaded.length === 0) throw new Error(`No wind chart could be loaded: ${notes.join(" ")}`);
  return loaded;
}

/** Adds images in order until the response budget is spent; later charts keep their URL only. */
function withImages(loaded: readonly Loaded[], includeImage: boolean, notes: string[]) {
  let budget = MAX_TOTAL_IMAGE_BYTES;
  const charts: ChartInfo[] = [];
  const images: ToolImage[] = [];
  for (const { info, image } of loaded) {
    const fits = includeImage && image.byteLength <= budget;
    if (includeImage && !fits)
      notes.push(`${info.title}: image left out to keep the response small; open ${info.url}.`);
    if (fits) {
      budget -= image.byteLength;
      images.push({ mimeType: image.mimeType, data: image.base64, title: info.title });
    }
    charts.push({ ...info, isImageIncluded: fits });
  }
  return { charts, images };
}

export async function getWeatherChart(input: GetWeatherChartInput): Promise<WeatherChartResult> {
  const now = new Date();
  const time = input.validTimeUtc ? new Date(input.validTimeUtc) : now;
  const notes: string[] = [];
  const loaded =
    input.chart === "sigwx"
      ? [await loadSigwx(input, { time, now }, notes)]
      : await loadWinds(input, { time, now }, notes);
  const { charts, images } = withImages(loaded, input.includeImage, notes);
  const route = routeText(input.routePoints ?? []);
  return {
    charts,
    images,
    readingGuide: input.chart === "sigwx" ? sigwxReadingGuide(route) : WIND_READING_GUIDE,
    notes,
  };
}
