// SIGWX chart selection: NOAA AWC's latest EUR chart first, then the WAFC London EUR chart on
// en.vedur.is for the 6-hourly slot nearest the time of interest; NOAA AWC's Middle East chart for
// middle_east. AWC comes first because en.vedur.is stopped updating (and became slow) in December 2026.

import { CHART_URLS } from "../../../config/constants";
import type { ImageMimeType } from "../../../types/tool-output";
import { fetchChartImage } from "../../../utils/weather/chart-image";

export interface SigwxChart {
  url: string;
  area: string;
  levels: string;
  issuer: string;
  /** Valid hour of the selected EUR slot ("00", "06", "12", "18"); null for "latest" charts. */
  slotUtc: string | null;
}

/**
 * A chart file older than this is not used: SIGWX charts are issued every 6 hours and each slot file
 * is replaced daily, so an older file means the feed has stopped (en.vedur.is did in December 2026).
 */
export const MAX_CHART_AGE_HR = 30;

/** Why a chart last modified at `lastModifiedUtc` is too old at `now`, or null when it is usable. */
export function staleChartReason(lastModifiedUtc: string | null, now: Date): string | null {
  if (lastModifiedUtc === null) return null;
  const ageHr = (now.getTime() - Date.parse(lastModifiedUtc)) / 3_600_000;
  return ageHr > MAX_CHART_AGE_HR
    ? `not updated since ${lastModifiedUtc} (${String(Math.round(ageHr))} h; limit ${String(MAX_CHART_AGE_HR)} h)`
    : null;
}

const SLOT_HOURS = [0, 6, 12, 18] as const;

function nearestSlot(time: Date): string {
  const hour = time.getUTCHours() + time.getUTCMinutes() / 60;
  const distance = (slot: number) => Math.min(Math.abs(slot - hour), 24 - Math.abs(slot - hour));
  const slot = SLOT_HOURS.reduce(
    (best, candidate) => (distance(candidate) < distance(best) ? candidate : best),
    0,
  );
  return String(slot).padStart(2, "0");
}

/** Charts to try, in order. */
export function sigwxCandidates(chartArea: "eur" | "middle_east", time: Date): SigwxChart[] {
  const awcEur: SigwxChart = {
    url: CHART_URLS.SIGWX_AWC.EUR,
    area: "EUR",
    levels: "FL100-450",
    issuer: "WAFC via NOAA AWC",
    slotUtc: null,
  };
  if (chartArea === "middle_east") {
    return [
      {
        url: CHART_URLS.SIGWX_AWC.MIDDLE_EAST,
        area: "Middle East",
        levels: "FL100-450",
        issuer: "WAFC via NOAA AWC",
        slotUtc: null,
      },
    ];
  }
  const slotUtc = nearestSlot(time);
  const slots = CHART_URLS.SIGWX_EUR as Record<string, string | undefined>;
  const url = slots[slotUtc];
  const vedur: SigwxChart[] = url
    ? [{ url, area: "EUR", levels: "FL100-450", issuer: "WAFC London via en.vedur.is", slotUtc }]
    : [];
  return [awcEur, ...vedur];
}

export interface LoadedChartImage {
  mimeType: ImageMimeType;
  base64: string;
  byteLength: number;
}

export interface LoadedSigwxChart {
  chart: SigwxChart & { lastModifiedUtc: string | null };
  image: LoadedChartImage;
  /** Candidates skipped, with why. */
  notes: string[];
}

/** The first candidate that loads and is not stale; throws, naming each one tried, when none does. */
export async function firstAvailableSigwxChart(
  candidates: readonly SigwxChart[],
  now: Date,
): Promise<LoadedSigwxChart> {
  const notes: string[] = [];
  for (const chart of candidates) {
    const image = await fetchChartImage(chart.url);
    const reason = image.isEmbedded ? staleChartReason(image.lastModifiedUtc, now) : image.reason;
    if (image.isEmbedded && reason === null) {
      const { mimeType, base64, byteLength, lastModifiedUtc } = image;
      return {
        chart: { ...chart, lastModifiedUtc },
        image: { mimeType, base64, byteLength },
        notes,
      };
    }
    notes.push(`${chart.url} not used: ${reason ?? "unknown"}`);
  }
  throw new Error(`No SIGWX chart could be loaded (${notes.join("; ")}). Try again later.`);
}

/** What a model should read on a SIGWX chart; `routeText` names the route when there is one. */
export function sigwxReadingGuide(routeText: string | null): string {
  const where = routeText
    ? `on or within about 150 NM of the route ${routeText}`
    : "over the area of interest";
  return [
    "Read the chart image: first its printed title, issue time and valid time, and compare the valid time with when you fly.",
    `Then list every feature drawn ${where}: CB areas (ISOL / OCNL / FRQ / EMBD, with tops), turbulence (CAT) areas and their levels, icing, jet streams (speed, level, depth), tropopause heights, and volcano, tropical cyclone or radiation symbols. Give flight levels as printed (XXX = above the chart's top).`,
    "Say so when nothing is drawn near the route. Your reading is an interpretation of the official chart, not official data.",
  ].join(" ");
}
