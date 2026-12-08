// Data the briefing could use from the user: required when a section could not be computed without
// it, optional when a typical or default value stood in for it.

import type { BriefingSection } from "./schema";

export interface MissingData {
  section: BriefingSection;
  /** What to ask the user for, as a phrase: "the C650's cruise fuel flow in pounds per hour". */
  ask: string;
  /** True when the section could not be computed without it. */
  isRequired: boolean;
}
