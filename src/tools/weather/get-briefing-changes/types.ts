/** Something that could not be loaded, so its changes are missing from the answer. */
export interface Unavailable {
  /** e.g. "TAF now", "international SIGMETs at sinceUtc", "NOTAMs LLBG". */
  source: string;
  reason: string;
}
