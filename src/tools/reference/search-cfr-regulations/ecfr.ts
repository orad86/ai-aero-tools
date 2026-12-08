// eCFR search API (GET https://www.ecfr.gov/api/search/v1/results), Title 14 only, current text
// only (date=current). Responses are validated with zod. Even with date=current the API can return
// two versions of a section, neither with an end date; the caller keeps the newest in effect.

import { z } from "zod";

import { ECFR_API, ecfrGet } from "../shared/ecfr";

const SEARCH_URL = `${ECFR_API}/search/v1/results`;

const text = z.string().nullish();

const ecfrResult = z.object({
  hierarchy: z.object({ part: text, section: text, appendix: text, subpart: text }),
  headings: z.object({ part: text, section: text, appendix: text }).partial(),
  full_text_excerpt: text,
  starts_on: text,
  ends_on: text,
  removed: z.boolean().nullish(),
});

const ecfrResponse = z.object({
  results: z.array(ecfrResult),
  meta: z.object({ total_count: z.number().nullish() }).partial().optional(),
});

export type EcfrResult = z.output<typeof ecfrResult>;

export interface EcfrQuery {
  query: string;
  part?: number;
  perPage: number;
}

/** One page of current Title 14 matches, in the API's ranking order. */
export async function searchEcfr({ query, part, perPage }: EcfrQuery): Promise<EcfrResult[]> {
  const params = new URLSearchParams({
    query,
    per_page: String(perPage),
    page: "1",
    date: "current",
    "hierarchy[title]": "14",
  });
  if (part !== undefined) params.set("hierarchy[part]", String(part));
  const response = await ecfrGet(`${SEARCH_URL}?${params.toString()}`, "application/json");
  if (!response.ok)
    throw new Error(`eCFR search answered HTTP ${String(response.status)}. Try again shortly.`);
  const body: unknown = await response.json().catch(() => null);
  const parsed = ecfrResponse.safeParse(body);
  if (!parsed.success) throw new Error("eCFR search answered in an unexpected format.");
  return parsed.data.results;
}
