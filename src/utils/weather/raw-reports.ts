// Raw METAR and TAF text for callers that read the raw reports (briefing, runway in use).

import { fetchMetars, fetchTaf, type DecodedMetar, type DecodedTaf } from "./aviation-weather";

/** Raw METAR and TAF text with their times, for callers that read the raw reports. */
export interface RawWeatherReports {
  metar: string;
  metarObsTime: number | null;
  metarReportTime: string | null;
  metarReceiptTime: string | null;
  taf: string;
  tafIssueTime: string | null;
  tafValidTimeFrom: number | null;
  tafValidTimeTo: number | null;
}

const NO_METAR = "No METAR data available";
const NO_TAF = "No TAF data available";

const unixSeconds = (iso: string) => Date.parse(iso) / 1000;

function rawMetar(metar: DecodedMetar | undefined) {
  return {
    metar: metar?.raw ?? NO_METAR,
    metarObsTime: metar ? unixSeconds(metar.observedAtUtc) : null,
    metarReportTime: metar?.reportedAtUtc ?? null,
    metarReceiptTime: metar?.receivedAtUtc ?? null,
  };
}

function rawTaf(taf: DecodedTaf | null) {
  return {
    taf: taf?.raw ?? NO_TAF,
    tafIssueTime: taf?.issuedAtUtc ?? null,
    tafValidTimeFrom: taf ? unixSeconds(taf.validFromUtc) : null,
    tafValidTimeTo: taf ? unixSeconds(taf.validToUtc) : null,
  };
}

/**
 * Latest raw METAR and TAF for an airport. A report that is missing or fails to load comes back as
 * "No METAR data available" / "No TAF data available", so callers can always show something.
 */
export async function getWeatherData(icaoCode: string): Promise<RawWeatherReports> {
  if (!/^[A-Za-z0-9]{3,4}$/.test(icaoCode)) throw new Error("Valid ICAO code is required");
  const icao = icaoCode.toUpperCase();
  const [metarResult, tafResult] = await Promise.allSettled([fetchMetars(icao), fetchTaf(icao)]);
  const metar = metarResult.status === "fulfilled" ? metarResult.value.metars[0] : undefined;
  const taf = tafResult.status === "fulfilled" ? tafResult.value : null;
  return { ...rawMetar(metar), ...rawTaf(taf) };
}
