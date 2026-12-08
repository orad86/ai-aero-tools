// Sanitizer for HTML that callers hand back to us (e.g. a nav log's
// formattedHtml passed into the flight briefing). Only the tags and attributes
// our own document generators produce are kept; everything that could run
// script or make the renderer fetch a URL is removed.

import sanitizeHtml from "sanitize-html";

const ALLOWED_HTML_TAGS = [
  "div",
  "span",
  "p",
  "br",
  "hr",
  "strong",
  "em",
  "b",
  "i",
  "small",
  "sup",
  "sub",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "caption",
  "colgroup",
  "col",
  "img",
];

const ALLOWED_SVG_TAGS = [
  "svg",
  "g",
  "line",
  "rect",
  "circle",
  "ellipse",
  "polyline",
  "polygon",
  "path",
  "text",
  "tspan",
];

const ALLOWED_SVG_ATTRIBUTES = [
  "viewBox",
  "xmlns",
  "width",
  "height",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "transform",
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-opacity",
  "opacity",
  "font-size",
  "font-weight",
  "font-family",
  "text-anchor",
  "dominant-baseline",
];

/**
 * CSS that can fetch a URL or hide one: url(), @import, legacy expression(),
 * and backslash escapes (which can spell "url" without the letters).
 */
const UNSAFE_CSS = /url\s*\(|@import|expression\s*\(|\\|javascript:/i;

/** Returns true when the CSS is free of anything that could load a resource. */
export function isSafeCss(css: string): boolean {
  return !UNSAFE_CSS.test(css);
}

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...ALLOWED_HTML_TAGS, ...ALLOWED_SVG_TAGS],
  allowedAttributes: {
    "*": ["class", "style", "colspan", "rowspan", "align", "title"],
    img: ["src", "alt", "width", "height"],
    ...Object.fromEntries(ALLOWED_SVG_TAGS.map((tag) => [tag, ALLOWED_SVG_ATTRIBUTES])),
  },
  // Images may only be inline data: URLs, never remote addresses.
  allowedSchemes: [],
  allowedSchemesByTag: { img: ["data"] },
  allowProtocolRelative: false,
  // Remove disallowed tags together with their content (scripts, iframes, ...).
  disallowedTagsMode: "discard",
  parser: { lowerCaseAttributeNames: false },
  transformTags: {
    "*": (tagName, attribs) => {
      if (attribs.style && !isSafeCss(attribs.style)) {
        const { style: _unsafeStyle, ...safeAttribs } = attribs;
        return { tagName, attribs: safeAttribs };
      }
      return { tagName, attribs };
    },
  },
};

/** Sanitize an HTML fragment so it can be embedded in a generated document. */
export function sanitizeEmbeddedHtml(html: string): string {
  return sanitizeHtml(html, SANITIZE_OPTIONS);
}

/**
 * Keep a `<style>` block only if its CSS cannot load anything; otherwise drop
 * it entirely. Returns the block unchanged or an empty string.
 */
export function sanitizeStyleBlock(styleBlock: string): string {
  const css = styleBlock.replace(/^<style[^>]*>|<\/style>$/gi, "");
  return isSafeCss(css) && !css.includes("<") ? `<style>${css}</style>` : "";
}
