import {
  fetchCurrentSigmets,
  sampleRoute,
  sigmetsNear,
  type NearbySigmet,
} from "../../../utils/weather/sigmets";
import { fetchChartImage } from "../../../utils/weather/chart-image";
import { sigwxCandidates, staleChartReason, type SigwxChart } from "./charts";
import { readSigwxChart, SIGWX_MODEL, type SigwxReading } from "./reading";
import type { AnalyzeSigwxChartsInput } from "./schema";

export interface SigwxAnalysisResult {
  /** The chart read, with the server's Last-Modified time (null when not sent). */
  chart: SigwxChart & { lastModifiedUtc: string | null };
  /** LLM reading of the chart near the route. Check it against the chart image before relying on it. */
  reading: SigwxReading;
  method: string;
  /** SIGMETs in force within sigmetRadiusNm of the route track (official text, not part of the chart reading). */
  sigmets: NearbySigmet[];
  notes: string[];
}

/** The first candidate that loads and is not stale; the others are named in notes. */
async function firstAvailableChart(
  candidates: SigwxChart[],
  now: Date,
): Promise<{ chart: SigwxAnalysisResult["chart"]; dataUrl: string; notes: string[] }> {
  const notes: string[] = [];
  for (const chart of candidates) {
    const image = await fetchChartImage(chart.url);
    const reason = image.isEmbedded ? staleChartReason(image.lastModifiedUtc, now) : image.reason;
    if (image.isEmbedded && reason === null) {
      return {
        chart: { ...chart, lastModifiedUtc: image.lastModifiedUtc },
        dataUrl: image.src,
        notes,
      };
    }
    notes.push(`${chart.url} not used: ${reason ?? "unknown"}`);
  }
  throw new Error(`No SIGWX chart could be loaded (${notes.join("; ")}). Try again later.`);
}

/** Selects and reads a SIGWX chart for the route, and adds the SIGMETs in force near it. */
export async function analyzeSigwxCharts(
  input: AnalyzeSigwxChartsInput,
): Promise<SigwxAnalysisResult> {
  const time = input.validTimeUtc ? new Date(input.validTimeUtc) : new Date();
  const [{ chart, dataUrl, notes }, sigmetResult] = await Promise.all([
    firstAvailableChart(sigwxCandidates(input.chartArea, time), new Date()),
    fetchCurrentSigmets().then(
      (sigmets) => ({ sigmets, error: null }),
      (error: unknown) => ({
        sigmets: [],
        error: error instanceof Error ? error.message : String(error),
      }),
    ),
  ]);
  const routeText = input.routePoints
    .map(
      (point) =>
        `${point.identifier ?? "point"} (${point.latitude.toFixed(2)}, ${point.longitude.toFixed(2)})`,
    )
    .join(" - ");
  const reading = await readSigwxChart(dataUrl, routeText);
  if (sigmetResult.error) notes.push(`SIGMETs unavailable: ${sigmetResult.error}`);
  return {
    chart,
    reading,
    method: `Chart image read by OpenAI ${SIGWX_MODEL}; an interpretation, not official data. Verify against the chart at chart.url.`,
    sigmets: sigmetsNear(
      sigmetResult.sigmets,
      sampleRoute(input.routePoints),
      input.sigmetRadiusNm,
    ),
    notes,
  };
}
