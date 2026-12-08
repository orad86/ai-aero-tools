// Embeds a document another tool produced (its formattedHtml) in a briefing section: keeps its
// styles and body, drops its own header and footer, and sanitizes both, since the caller hands the
// HTML back to us.

import { sanitizeEmbeddedHtml, sanitizeStyleBlock } from "../../../utils/html-sanitizer";

const DIV_TAG = /<div\b[^>]*>|<\/div>/gi;

/** End (exclusive) of the <div> element that opens at `start`, or -1 when its tags do not balance. */
function elementEnd(html: string, start: number): number {
  const tags = new RegExp(DIV_TAG.source, "gi");
  tags.lastIndex = start;
  let depth = 0;
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    depth += match[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return tags.lastIndex;
  }
  return -1;
}

/** The HTML without any <div class="className"> element (and what it holds). */
function withoutDivs(html: string, className: string): string {
  const opening = `<div class="${className}"`;
  let result = html;
  for (let start = result.indexOf(opening); start !== -1; start = result.indexOf(opening)) {
    const end = elementEnd(result, start);
    if (end === -1) break;
    result = result.slice(0, start) + result.slice(end);
  }
  return result;
}

/** Sanitized styles and body of a complete HTML document, without its .doc-header and .doc-footer. */
export function embeddableHtml(html: string): string {
  const styles = (html.match(/<style[^>]*>[\s\S]*?<\/style>/gi) ?? []).map(sanitizeStyleBlock);
  const body = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ?? html;
  const content = withoutDivs(withoutDivs(body, "doc-header"), "doc-footer");
  return `${styles.join("\n")}\n${sanitizeEmbeddedHtml(content)}`;
}
