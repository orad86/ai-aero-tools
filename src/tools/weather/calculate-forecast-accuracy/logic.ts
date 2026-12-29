import { LRUCache } from "../../../utils/lru-cache";
import { fetchPastMetarWinds } from "../../../utils/weather/metar-archive";
import { fetchDayAheadHourly } from "../../../utils/weather/open-meteo";
import { requireBundledAirport, type BundledAirport } from "../../airspace/shared/airport-lookup";
import { pairWinds, type PairedWinds } from "./pairs";
import type { CalculateForecastAccuracyInput } from "./schema";
import { accuracyBlocks, windAccuracy, type AccuracyBlock, type WindAccuracy } from "./statistics";

const MS_PER_DAY = 86_400_000;
const DEFAULT_YEARS = 2;
const MAX_YEARS = 3;
const LEAD_TIME_HR = 24;
/** Past winds and forecasts hardly change, so a repeated question is answered from memory. */
const pairCache = new LRUCache<string, PairedWinds>(20, MS_PER_DAY);

export function clearForecastAccuracyCache(): void {
  pairCache.clear();
}

export interface ForecastAccuracyResult {
  icao: string;
  name: string;
  startDate: string;
  endDate: string;
  forecast: { kind: "model"; leadTimeHr: number; source: string };
  observations: { kind: "routine_metar"; source: string };
  hoursInPeriod: number;
  hoursWithoutForecast: number;
  hoursWithoutMetar: number;
  minSampleCount: number;
  minDirectionWindKt: number;
  overall: WindAccuracy;
  blocks: AccuracyBlock[];
  notes: string[];
}

interface Period {
  startDate: string;
  endDate: string;
}

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The day after the same date `years` earlier: with `date`, a span of exactly that many years. */
function yearsUpTo(date: string, years: number): string {
  const start = new Date(`${date}T00:00:00Z`);
  start.setUTCFullYear(start.getUTCFullYear() - years);
  return isoDate(start.getTime() + MS_PER_DAY);
}

function comparedPeriod(input: CalculateForecastAccuracyInput, now: Date): Period {
  const yesterday = isoDate(now.getTime() - MS_PER_DAY);
  const endDate = input.endDate ?? yesterday;
  const startDate = input.startDate ?? yearsUpTo(endDate, DEFAULT_YEARS);
  if (endDate > yesterday) {
    throw new Error(
      `endDate ${endDate} is not over yet: only complete past days are compared. Use ${yesterday} or earlier.`,
    );
  }
  if (startDate > endDate) {
    throw new Error(`startDate ${startDate} is after endDate ${endDate}. Swap them.`);
  }
  if (startDate < yearsUpTo(endDate, MAX_YEARS)) {
    throw new Error(
      `${startDate} to ${endDate} is more than ${String(MAX_YEARS)} years. Shorten the period, or split it.`,
    );
  }
  return { startDate, endDate };
}

async function pairedWinds(airport: BundledAirport, period: Period): Promise<PairedWinds> {
  const key = `${airport.icao}/${period.startDate}/${period.endDate}`;
  const cached = pairCache.get(key);
  if (cached) return cached;
  // One after the other: the METAR archive is the one that fails, and then the forecasts are not needed.
  const observed = await fetchPastMetarWinds({ icao: airport.icao, ...period });
  if (observed.length === 0) {
    throw new Error(
      `The Iowa Environmental Mesonet archive has no METAR wind for ${airport.icao} from ${period.startDate} to ` +
        `${period.endDate}. The airport may not issue METARs; try a nearby one that does.`,
    );
  }
  const forecast = await fetchDayAheadHourly({
    point: airport,
    variables: ["wind_speed_10m", "wind_direction_10m"],
    ...period,
  });
  const paired = pairWinds(forecast, observed);
  if (paired.pairs.length === 0) {
    throw new Error(
      `No hour from ${period.startDate} to ${period.endDate} has both a day-ahead forecast and a METAR at ` +
        `${airport.icao}. The forecast archive starts in January 2024.`,
    );
  }
  pairCache.set(key, paired);
  return paired;
}

function resultNotes(blocks: readonly AccuracyBlock[], minSampleCount: number): string[] {
  const notes = [
    "The forecast is a weather model's wind, not a TAF: this says nothing about how accurate the airport's TAFs are.",
    "Averages of past errors. A single day can be much further off, and gusts are not compared.",
  ];
  const fewCount = blocks.filter((block) => block.hasFewSamples).length;
  const fewDirectionCount = blocks.filter((block) => block.hasFewDirectionSamples).length;
  if (fewDirectionCount > 0) {
    notes.push(
      `Of ${String(blocks.length)} blocks, ${String(fewCount)} have fewer than ${String(minSampleCount)} hours of ` +
        `speed and ${String(fewDirectionCount)} of direction: those figures are weak evidence.`,
    );
  }
  return notes;
}

/** Day-ahead model wind against the METARs of an airport, overall and by season and time of day. */
export async function calculateForecastAccuracy(
  input: CalculateForecastAccuracyInput,
  now = new Date(),
): Promise<ForecastAccuracyResult> {
  const period = comparedPeriod(input, now);
  const airport = await requireBundledAirport(
    input.icao,
    "use a nearby airport that issues METARs",
  );
  const { pairs, ...hours } = await pairedWinds(airport, period);
  const { minSampleCount, minDirectionWindKt } = input;
  const blocks = accuracyBlocks(pairs, { minSampleCount, minDirectionWindKt });
  return {
    icao: airport.icao,
    name: airport.name,
    ...period,
    forecast: {
      kind: "model",
      leadTimeHr: LEAD_TIME_HR,
      source:
        "Weather data by Open-Meteo.com (https://open-meteo.com/, CC BY 4.0), best-match models",
    },
    observations: {
      kind: "routine_metar",
      source: "Iowa Environmental Mesonet, Iowa State University",
    },
    ...hours,
    minSampleCount,
    minDirectionWindKt,
    overall: windAccuracy(pairs, { minSampleCount, minDirectionWindKt }),
    blocks,
    notes: resultNotes(blocks, minSampleCount),
  };
}
