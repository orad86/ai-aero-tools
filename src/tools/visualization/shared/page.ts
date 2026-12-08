// The HTML page around a rendered SVG: the shared document header, footer and styles.

import { DESIGN_TOKENS, generateHtmlDocument } from "../../../utils/html-templates";

const DISCLAIMER =
  "For planning and illustration only, not for operational navigation. Verify against official charts and sources.";

const STYLES = `
  .visualization { text-align: center; padding: ${DESIGN_TOKENS.spacing.md}; }
  .visualization svg { max-width: 100%; height: auto; border: 1px solid ${DESIGN_TOKENS.colors.border.light}; border-radius: 8px; background: white; }
`;

/** A complete HTML page showing the SVG; `after` is trusted markup built by the renderer. */
export function renderPage(options: {
  title: string;
  svg: string;
  after?: string;
  additionalStyles?: string;
}): string {
  return generateHtmlDocument({
    title: options.title,
    content: `<div class="visualization">${options.svg}</div>${options.after ?? ""}`,
    disclaimer: DISCLAIMER,
    additionalStyles: STYLES + (options.additionalStyles ?? ""),
  });
}
