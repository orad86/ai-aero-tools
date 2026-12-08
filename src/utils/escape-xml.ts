// XML/HTML escaping utility for safe string embedding in SVG/HTML

const XML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Values that may be interpolated into markup. `null`/`undefined` become "". */
export type EscapableValue = string | number | boolean | null | undefined;

/**
 * Escape a value for safe embedding in XML/SVG/HTML text or attribute values.
 * Prevents XSS when embedding dynamic values in generated markup.
 */
export function escapeXml(value: EscapableValue): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"']/g, (char) => XML_ESCAPE_MAP[char] ?? char);
}

/**
 * Escape a value for HTML. Same rules as `escapeXml`; use this name in HTML
 * templates so the intent is obvious. Every value that did not come from our
 * own template code (user input, API data, NOTAM/METAR text) must go through it.
 */
export const escapeHtml = escapeXml;
