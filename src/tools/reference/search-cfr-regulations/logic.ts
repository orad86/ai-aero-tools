// search_cfr_regulations: current 14 CFR sections and appendices matching a query, one version each.

import { decodeEntities } from "../../../utils/html-entities";
import { citationOf } from "../shared/ecfr";
import { searchEcfr, type EcfrResult } from "./ecfr";
import type { SearchCfrRegulationsInput } from "./schema";

const EXCERPT_MAX_CHARS = 500;
/** Extra matches asked for, since duplicate versions are dropped. */
const OVERFETCH = 3;
const MAX_PAGE = 60;

export interface CfrRegulation {
  /** e.g. "14 CFR 91.151" or "14 CFR Part 91, Appendix D". */
  citation: string;
  part: string;
  section: string | null;
  appendix: string | null;
  heading: string;
  partHeading: string | null;
  /** The matching passage, plain text, at most 500 characters. */
  excerpt: string;
  /** Date this version took effect, YYYY-MM-DD. */
  effectiveDate: string | null;
}

export interface CfrSearchResult {
  query: string;
  part: number | null;
  results: CfrRegulation[];
  notes: string[];
}

/** Plain text: highlight tags removed, entities decoded, whitespace collapsed. */
function plain(html: string | null | undefined): string {
  return decodeEntities((html ?? "").replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(value: string): string {
  return value.length > EXCERPT_MAX_CHARS ? `${value.slice(0, EXCERPT_MAX_CHARS - 1)}…` : value;
}

const keyOf = (result: EcfrResult) =>
  `${result.hierarchy.part ?? ""}|${result.hierarchy.section ?? result.hierarchy.appendix ?? ""}`;

/** One result per section: the newest version already in effect; future versions are skipped. */
function currentVersions(results: EcfrResult[], today: string) {
  const kept = new Map<string, EcfrResult>();
  let pending = 0;
  for (const result of results) {
    if (result.removed === true) continue;
    const startsOn = result.starts_on ?? "";
    if (startsOn > today) {
      pending += 1;
      continue;
    }
    const key = keyOf(result);
    const previous = kept.get(key);
    if (!previous || startsOn > (previous.starts_on ?? "")) kept.set(key, result);
  }
  return { kept: [...kept.values()], pending };
}

function regulationOf(result: EcfrResult): CfrRegulation {
  const part = result.hierarchy.part ?? "";
  const section = result.hierarchy.section ?? null;
  const appendix = result.hierarchy.appendix ?? null;
  return {
    citation: citationOf(part, section, appendix),
    part,
    section,
    appendix,
    heading: plain(result.headings.section ?? result.headings.appendix),
    partHeading: plain(result.headings.part) || null,
    excerpt: truncate(plain(result.full_text_excerpt)),
    effectiveDate: result.starts_on ?? null,
  };
}

/** Current 14 CFR matches for the query, in eCFR's ranking order. */
export async function searchCfrRegulations(
  input: SearchCfrRegulationsInput,
  now = new Date(),
): Promise<CfrSearchResult> {
  const perPage = Math.min(MAX_PAGE, input.maxResults * OVERFETCH);
  const raw = await searchEcfr({ query: input.query, part: input.part, perPage });
  const { kept, pending } = currentVersions(raw, now.toISOString().slice(0, 10));
  const results = kept.slice(0, input.maxResults).map(regulationOf);
  const notes = [
    "Current text from the eCFR (an editorial compilation, not the official legal edition).",
  ];
  if (pending > 0)
    notes.push(`${String(pending)} amended version(s) not yet in effect were left out.`);
  if (results.length === 0)
    notes.push("No current 14 CFR section matches; try fewer or other words.");
  return { query: input.query, part: input.part ?? null, results, notes };
}
