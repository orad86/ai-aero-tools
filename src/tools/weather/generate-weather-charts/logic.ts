import {
  CHART_ALLOWED_DOMAINS,
  fetchChartImage,
  isAllowedChartUrl,
} from "../../../utils/weather/chart-image";
import { chartsHtml } from "./html";
import type { GenerateWeatherChartsInput } from "./schema";

export interface WeatherChartsResult {
  formattedHtml: string;
  charts: {
    title: string;
    url: string;
    validTime: string | null;
    isEmbedded: boolean;
    /** The image server's Last-Modified time; check it against the chart's printed validity. */
    lastModifiedUtc: string | null;
    note: string | null;
  }[];
  /** Charts left out because their URL is not https on an allowed chart host. */
  skippedCharts: { title: string; url: string; reason: string }[];
}

/** Fetches the allowlisted charts in parallel and lays them out as an HTML fragment. */
export async function generateWeatherCharts({
  charts,
}: GenerateWeatherChartsInput): Promise<WeatherChartsResult> {
  const allowed = charts.filter((chart) => isAllowedChartUrl(chart.url));
  const skippedCharts = charts
    .filter((chart) => !isAllowedChartUrl(chart.url))
    .map((chart) => ({
      title: chart.title,
      url: chart.url,
      reason: `Chart URL must be https on one of: ${CHART_ALLOWED_DOMAINS.join(", ")}`,
    }));
  const rendered = await Promise.all(
    allowed.map(async (chart) => {
      const image = await fetchChartImage(chart.url);
      return image.isEmbedded
        ? { ...chart, imageSrc: image.src, lastModifiedUtc: image.lastModifiedUtc, note: null }
        : { ...chart, imageSrc: null, lastModifiedUtc: null, note: image.reason };
    }),
  );
  return {
    formattedHtml: chartsHtml(rendered),
    charts: rendered.map((chart) => ({
      title: chart.title,
      url: chart.url,
      validTime: chart.validTime ?? null,
      isEmbedded: chart.imageSrc !== null,
      lastModifiedUtc: chart.lastModifiedUtc,
      note: chart.note,
    })),
    skippedCharts,
  };
}
