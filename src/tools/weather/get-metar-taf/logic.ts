import {
  fetchMetars,
  fetchTaf,
  type DecodedMetar,
  type DecodedTaf,
  type MetarReports,
  type StationInfo,
} from "../../../utils/weather/aviation-weather";
import type { GetMetarTafInput } from "./schema";

export const METAR_TAF_SOURCE = "NOAA Aviation Weather Center (aviationweather.gov)";

export interface MetarTafResult {
  icao: string;
  station: StationInfo | null;
  /** The latest METAR, decoded; null when the station has none in the window. */
  metar: DecodedMetar | null;
  /** Older METARs in the window, newest first (empty unless metarHistoryHr > 1). */
  metarHistory: DecodedMetar[];
  /** The current TAF with its change groups; null when the station issues none. */
  taf: DecodedTaf | null;
  notes: string[];
  source: string;
}

const reason = (result: PromiseSettledResult<unknown>) =>
  result.status === "rejected"
    ? String(result.reason instanceof Error ? result.reason.message : result.reason)
    : "";

/** Why the METAR or the TAF is missing, when one of them is. */
function missingNotes(params: {
  metar: DecodedMetar | undefined;
  taf: DecodedTaf | null;
  metarResult: PromiseSettledResult<unknown>;
  tafResult: PromiseSettledResult<unknown>;
  metarHistoryHr: number;
}): string[] {
  const notes: string[] = [];
  if (!params.metar) {
    notes.push(
      params.metarResult.status === "rejected"
        ? `METAR unavailable: ${reason(params.metarResult)}`
        : `No METAR in the last ${String(params.metarHistoryHr + 1)} h.`,
    );
  }
  if (!params.taf) {
    notes.push(
      params.tafResult.status === "rejected"
        ? `TAF unavailable: ${reason(params.tafResult)}`
        : "No current TAF (the station may not issue one).",
    );
  }
  return notes;
}

const HOUR_MS = 3_600_000;

/** The older METARs observed within `hours` of the newest one. */
function withinHours(
  older: readonly DecodedMetar[],
  newest: DecodedMetar | undefined,
  hours: number,
): DecodedMetar[] {
  if (!newest) return [];
  const since = Date.parse(newest.observedAtUtc) - hours * HOUR_MS;
  return older.filter((metar) => Date.parse(metar.observedAtUtc) >= since);
}

/**
 * Latest METAR (plus optional history) and current TAF, decoded by the source. Fails only when
 * there is neither a METAR nor a TAF.
 */
export async function getMetarTaf({
  icao,
  metarHistoryHr,
}: GetMetarTafInput): Promise<MetarTafResult> {
  const [metarResult, tafResult] = await Promise.allSettled([
    // one hour more: an hourly station's latest METAR is often just over an hour old
    fetchMetars(icao, metarHistoryHr + 1),
    fetchTaf(icao),
  ]);
  const reports: MetarReports =
    metarResult.status === "fulfilled" ? metarResult.value : { station: null, metars: [] };
  const taf = tafResult.status === "fulfilled" ? tafResult.value : null;
  const [metar, ...older] = reports.metars;
  const metarHistory = withinHours(older, metar, metarHistoryHr);

  if (!metar && !taf) {
    const failures = [reason(metarResult), reason(tafResult)].filter(Boolean);
    throw new Error(
      failures.length > 0
        ? `Could not load weather for ${icao}: ${failures.join("; ")}. Try again shortly.`
        : `No METAR or TAF for ${icao}: aviationweather.gov has no current report for it. Check the code, or try a nearby airport with a weather station.`,
    );
  }

  const notes = missingNotes({ metar, taf, metarResult, tafResult, metarHistoryHr });

  return {
    icao,
    station: reports.station,
    metar: metar ?? null,
    metarHistory,
    taf,
    notes,
    source: METAR_TAF_SOURCE,
  };
}
