// eCFR versioner API: the full text of one 14 CFR section or appendix, as XML
// (GET /api/versioner/v1/full/{date}/title-14.xml?section=91.151). The date must be an issue date;
// "current" is refused, so the latest one is read from /api/versioner/v1/titles.json and kept for an
// hour.

import { z } from "zod";

import { ECFR_API, ecfrGet } from "../shared/ecfr";

const VERSIONER = `${ECFR_API}/versioner/v1`;
const DATE_TTL_MS = 60 * 60_000;
const TITLE_NUMBER = 14;

const titlesResponse = z.object({
  titles: z.array(
    z.object({
      number: z.number(),
      up_to_date_as_of: z.iso.date().nullish(),
      latest_issue_date: z.iso.date().nullish(),
    }),
  ),
});

let cachedDate: { value: string; fetchedAtMs: number } | null = null;

/** Forgets the cached issue date (tests). */
export function clearVersionerCache(): void {
  cachedDate = null;
}

async function getOk(url: string, accept: string): Promise<Response> {
  const response = await ecfrGet(url, accept);
  if (!response.ok && response.status !== 404)
    throw new Error(`eCFR answered HTTP ${String(response.status)}. Try again shortly.`);
  return response;
}

/** The date 14 CFR is up to date as of on the eCFR, YYYY-MM-DD. */
export async function currentTitle14Date(nowMs = Date.now()): Promise<string> {
  if (cachedDate && nowMs - cachedDate.fetchedAtMs < DATE_TTL_MS) return cachedDate.value;
  const response = await getOk(`${VERSIONER}/titles.json`, "application/json");
  const parsed = titlesResponse.safeParse(await response.json().catch(() => null));
  const title = parsed.success
    ? parsed.data.titles.find((entry) => entry.number === TITLE_NUMBER)
    : undefined;
  const value = title?.up_to_date_as_of ?? title?.latest_issue_date;
  if (!value) throw new Error("eCFR titles list answered in an unexpected format.");
  cachedDate = { value, fetchedAtMs: nowMs };
  return value;
}

export interface CfrLocation {
  section?: string;
  part?: number;
  appendix?: string;
}

/** The section or appendix as eCFR XML, or null when eCFR has no such section on that date. */
export async function fetchCfrXml(date: string, location: CfrLocation): Promise<string | null> {
  const params = new URLSearchParams();
  if (location.part !== undefined) params.set("part", String(location.part));
  if (location.section !== undefined) params.set("section", location.section);
  if (location.appendix !== undefined) params.set("appendix", location.appendix);
  const url = `${VERSIONER}/full/${date}/title-14.xml?${params.toString()}`;
  const response = await getOk(url, "application/xml");
  if (response.status === 404) return null;
  const xml = await response.text();
  if (!/<DIV\d/.test(xml)) throw new Error("eCFR answered in an unexpected format.");
  return xml;
}
