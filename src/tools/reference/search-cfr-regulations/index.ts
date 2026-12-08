// search_cfr_regulations: current 14 CFR (FAA) regulations matching a query.

import { defineTool } from "../../define-tool";
import { ECFR_HOST } from "../shared/ecfr";
import { searchCfrRegulations } from "./logic";
import { searchCfrRegulationsInput } from "./schema";

export const searchCfrRegulationsTool = defineTool({
  name: "search_cfr_regulations",
  description:
    "Search the current text of 14 CFR (U.S. FAA regulations, Title 14) on the eCFR. Inputs: query, " +
    "optional part (e.g. 91) and maxResults. Returns results, one current version per section " +
    "(citation e.g. 14 CFR 91.151, part, section or appendix, heading, the matching excerpt, " +
    "effectiveDate), and notes. Pairs well with: get_cfr_section (full text), check_flight_compliance.",
  input: searchCfrRegulationsInput,
  example: { query: "VFR fuel requirements", part: 91, maxResults: 5 },
  network: [ECFR_HOST],
  run: (input) => searchCfrRegulations(input),
});

export { searchCfrRegulationsInput, type SearchCfrRegulationsInput } from "./schema";
export type { CfrRegulation, CfrSearchResult } from "./logic";
