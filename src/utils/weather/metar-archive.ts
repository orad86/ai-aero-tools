// Past METAR winds from the Iowa Environmental Mesonet's ASOS/AWOS/METAR archive (Iowa State University,
// public domain): https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?help

import { quickConnectGet } from "../quick-connect";
import { HttpStatusError, withRetry } from "../retry";
import { USER_AGENT } from "../user-agent";

export const METAR_ARCHIVE_HOST = "mesonet.agron.iastate.edu";
const TIMEOUT_MS = 25_000;
const MS_PER_DAY = 86_400_000;
/** Routine reports (METAR), without specials (SPECI). */
const ROUTINE_REPORTS = "3";

export interface ObservedWind {
  timeMs: number;
  /** Degrees true; null when the report gave none (a variable wind). */
  directionDeg: number | null;
  speedKt: number;
}

async function requestArchive(query: URLSearchParams): Promise<string> {
  const url = `https://${METAR_ARCHIVE_HOST}/cgi-bin/request/asos.py?${query.toString()}`;
  try {
    return await withRetry(async () => {
      const response = await quickConnectGet(url, {
        headers: { "User-Agent": USER_AGENT },
        timeoutMs: TIMEOUT_MS,
      });
      if (response.ok) return response.text();
      throw new HttpStatusError(`HTTP ${String(response.status)}`, response);
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The METAR archive (Iowa Environmental Mesonet, ${METAR_ARCHIVE_HOST}) could not be read: ${reason}. ` +
        "It is sometimes out of reach for a few minutes; try again later.",
    );
  }
}

/** A number, or null for "M" (missing) and anything else that is not one. */
function numberOrNull(field: string | undefined): number | null {
  const value = field ? Number(field) : NaN;
  return Number.isFinite(value) ? value : null;
}

/** One line of the CSV: station, valid ("2026-12-27 00:50", UTC), drct, sknt. */
function parseLine(line: string): ObservedWind | null {
  const [, valid = "", direction, speed] = line.split(",");
  const timeMs = Date.parse(`${valid.replace(" ", "T")}:00Z`);
  const speedKt = numberOrNull(speed);
  if (Number.isNaN(timeMs) || speedKt === null) return null;
  return { timeMs, directionDeg: numberOrNull(direction), speedKt };
}

/** Winds of the routine METARs of a station from `startDate` to `endDate` (YYYY-MM-DD, UTC, both included), oldest first. */
export async function fetchPastMetarWinds(params: {
  icao: string;
  startDate: string;
  endDate: string;
}): Promise<ObservedWind[]> {
  const endMs = Date.parse(`${params.endDate}T00:00:00Z`) + MS_PER_DAY;
  const query = new URLSearchParams({
    station: params.icao,
    data: "drct,sknt",
    sts: `${params.startDate}T00:00:00Z`,
    ets: `${new Date(endMs).toISOString().slice(0, 19)}Z`,
    tz: "UTC",
    report_type: ROUTINE_REPORTS,
  });
  const [header = "", ...lines] = (await requestArchive(query)).split("\n");
  if (!header.startsWith("station,valid,drct,sknt")) {
    throw new Error(`The METAR archive sent an unexpected answer: ${header.slice(0, 200)}`);
  }
  return lines.map(parseLine).filter((wind) => wind !== null);
}
