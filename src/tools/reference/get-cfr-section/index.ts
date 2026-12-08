// get_cfr_section: the full current text of a 14 CFR section or appendix, from the eCFR API.

import { defineTool } from "../../define-tool";
import { ECFR_HOST } from "../shared/ecfr";
import { getCfrSection } from "./logic";
import { getCfrSectionInput } from "./schema";

export const getCfrSectionTool = defineTool({
  name: "get_cfr_section",
  description:
    "Full current text of one 14 CFR section or appendix (U.S. FAA regulations) from the eCFR. " +
    "Inputs: section (e.g. 91.151), or part with appendix as search_cfr_regulations names it " +
    "(e.g. part 91, 'Appendix D to Part 91'); optional maxChars (default 20000). Returns citation, " +
    "heading, text (one paragraph or table row per line, cells separated by ' | '), isTruncated, " +
    "source (amendment citations), upToDateAsOf and notes. Pairs well with: search_cfr_regulations.",
  input: getCfrSectionInput,
  example: { section: "91.151" },
  network: [ECFR_HOST],
  run: (input) => getCfrSection(input),
});

export { getCfrSectionInput, type GetCfrSectionInput } from "./schema";
export type { CfrSectionResult } from "./logic";
export { clearVersionerCache } from "./versioner";
