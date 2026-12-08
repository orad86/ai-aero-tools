// eCFR XML → plain text. Block elements (paragraphs, headings, notes, table rows) become lines;
// table cells are joined with " | "; inline markup (italics, fractions) keeps its text. The
// amendment citations (<CITA>) are returned apart from the body.

import { decodeEntities } from "../../../utils/html-entities";

const BLOCK_TAG =
  /<\/?(?:HEAD|P|FP|PSPACE|HED|HD\d?|TR|NOTE|EDNOTE|EFFDNOT|EXTRACT|AUTH|SOURCE|TABLE|DIV\d+)\b[^>]*>/gi;

export interface CfrText {
  heading: string;
  /** The body, one paragraph or table row per line. */
  lines: string[];
  /** Amendment citations, e.g. "[Docket 18334, 54 FR 34314, Aug. 18, 1989]"; null when none. */
  source: string | null;
}

function textOf(fragment: string): string {
  return decodeEntities(fragment.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

function firstElement(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i").exec(xml);
  return match ? textOf(match[1] ?? "") : null;
}

function bodyLines(xml: string): string[] {
  return xml
    .replace(/\s+/g, " ") // the XML's own line breaks fall between cells and inside paragraphs
    .replace(/<\/T[DH]>/gi, " | ")
    .replace(BLOCK_TAG, "\n")
    .split("\n")
    .map((line) => textOf(line).replace(/(?:\s*\|)+\s*$/, ""))
    .filter((line) => line !== "");
}

/** Heading, body lines and amendment citations of an eCFR section or appendix. */
export function cfrText(xml: string): CfrText {
  const withoutProlog = xml.replace(/<\?xml[^>]*\?>/i, "");
  const heading = firstElement(withoutProlog, "HEAD") ?? "";
  const source = firstElement(withoutProlog, "CITA");
  const body = withoutProlog
    .replace(/<HEAD\b[^>]*>[\s\S]*?<\/HEAD>/i, "")
    .replace(/<CITA\b[^>]*>[\s\S]*?<\/CITA>/i, "");
  return { heading, lines: bodyLines(body), source: source === "" ? null : source };
}
