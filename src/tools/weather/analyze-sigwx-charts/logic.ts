import type { ToolImage } from "../../../types/tool-output";
import {
  fetchCurrentSigmets,
  sampleRoute,
  sigmetsNear,
  type NearbySigmet,
} from "../../../utils/weather/sigmets";
import {
  firstAvailableSigwxChart,
  sigwxAreaFor,
  sigwxCandidates,
  sigwxReadingGuide,
  type SigwxChart,
} from "../shared/sigwx-charts";
import type { AnalyzeSigwxChartsInput } from "./schema";

export interface SigwxAnalysisResult {
  /** The chart selected, with the server's Last-Modified time (null when not sent). */
  chart: SigwxChart & { lastModifiedUtc: string | null; isImageIncluded: boolean };
  /** The chart image, for the calling model to read (empty when includeImage is false). */
  images: ToolImage[];
  /** What to read on the chart for this route. */
  readingGuide: string;
  /** SIGMETs in force within sigmetRadiusNm of the route track (official text). */
  sigmets: NearbySigmet[];
  notes: string[];
}

const routeText = (points: AnalyzeSigwxChartsInput["routePoints"]) =>
  points
    .map(
      (point) =>
        `${point.identifier ?? "point"} (${point.latitude.toFixed(2)}, ${point.longitude.toFixed(2)})`,
    )
    .join(" - ");

/** Selects the SIGWX chart for the route, returns it as an image, and adds the SIGMETs in force near it. */
export async function analyzeSigwxCharts(
  input: AnalyzeSigwxChartsInput,
): Promise<SigwxAnalysisResult> {
  const time = input.validTimeUtc ? new Date(input.validTimeUtc) : new Date();
  const { area, note } = sigwxAreaFor(input.chartArea, input.routePoints);
  const [loaded, sigmetResult] = await Promise.all([
    firstAvailableSigwxChart(sigwxCandidates(area, time), new Date()),
    fetchCurrentSigmets().then(
      (sigmets) => ({ sigmets, error: null }),
      (error: unknown) => ({
        sigmets: [],
        error: error instanceof Error ? error.message : String(error),
      }),
    ),
  ]);
  const { chart, image } = loaded;
  const notes = [...(note ? [note] : []), ...loaded.notes];
  if (sigmetResult.error) notes.push(`SIGMETs unavailable: ${sigmetResult.error}`);
  const title = `SIGWX ${chart.levels} ${chart.area}`;
  return {
    chart: { ...chart, isImageIncluded: input.includeImage },
    images: input.includeImage ? [{ mimeType: image.mimeType, data: image.base64, title }] : [],
    readingGuide: sigwxReadingGuide(routeText(input.routePoints)),
    sigmets: sigmetsNear(
      sigmetResult.sigmets,
      sampleRoute(input.routePoints),
      input.sigmetRadiusNm,
    ),
    notes,
  };
}
