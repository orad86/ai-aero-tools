// get_cfr_section: the full current text of one 14 CFR section or appendix.

import { citationOf } from "../shared/ecfr";
import type { GetCfrSectionInput } from "./schema";
import { cfrText } from "./text";
import { currentTitle14Date, fetchCfrXml } from "./versioner";

export interface CfrSectionResult {
  /** e.g. "14 CFR 91.151" or "14 CFR Part 91, Appendix D". */
  citation: string;
  part: string;
  section: string | null;
  appendix: string | null;
  /** As printed, e.g. "§ 91.151 Fuel requirements for flight in VFR conditions." */
  heading: string;
  /** One paragraph or table row per line; table cells separated by " | ". */
  text: string;
  /** True when text was cut at maxChars. */
  isTruncated: boolean;
  /** Amendment citations; null when the section has none. */
  source: string | null;
  /** The eCFR text is up to date as of this date, YYYY-MM-DD. */
  upToDateAsOf: string;
  notes: string[];
}

function nameOf(input: GetCfrSectionInput): string {
  return input.section
    ? `section ${input.section}`
    : `${input.appendix ?? ""} (part ${String(input.part)})`;
}

/** The section or appendix, cut at maxChars. */
export async function getCfrSection(input: GetCfrSectionInput): Promise<CfrSectionResult> {
  const date = await currentTitle14Date();
  const xml = await fetchCfrXml(date, input);
  if (xml === null)
    throw new Error(
      `No ${nameOf(input)} in the current 14 CFR (eCFR, as of ${date}). Check the number, e.g. 91.151; search_cfr_regulations finds sections by words.`,
    );
  const { heading, lines, source } = cfrText(xml);
  const full = lines.join("\n");
  const isTruncated = full.length > input.maxChars;
  const part = input.part !== undefined ? String(input.part) : (input.section ?? "").split(".")[0];
  const section = input.section ?? null;
  const appendix = input.appendix ?? null;
  const notes = [
    `Current text from the eCFR (an editorial compilation, not the official legal edition), up to date as of ${date}.`,
  ];
  if (isTruncated)
    notes.push(
      `Text cut at ${String(input.maxChars)} of ${String(full.length)} characters; raise maxChars (up to 100000) for more.`,
    );
  return {
    citation: citationOf(part ?? "", section, appendix),
    part: part ?? "",
    section,
    appendix,
    heading,
    text: isTruncated ? full.slice(0, input.maxChars) : full,
    isTruncated,
    source,
    upToDateAsOf: date,
    notes,
  };
}
