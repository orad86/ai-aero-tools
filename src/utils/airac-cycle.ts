// AIRAC cycles: aeronautical data changes on a fixed 28-day schedule (ICAO Annex 15).
// Cycle 2001 took effect on 2020-01-02; every cycle since is 28 days later.

const EPOCH_MS = Date.UTC(2020, 0, 2);
const CYCLE_MS = 28 * 24 * 60 * 60 * 1000;

/** Number of whole AIRAC cycles since cycle 2001 (negative before 2020-01-02). */
export function airacCycleIndex(date: Date): number {
  return Math.floor((date.getTime() - EPOCH_MS) / CYCLE_MS);
}

export interface AiracCycle {
  /** YYNN, e.g. "2613" for the 13th cycle of 2026. */
  ident: string;
  /** Date the cycle took effect, YYYY-MM-DD. */
  effectiveDate: string;
}

/** The AIRAC cycle in effect on `date`. */
export function airacCycleAt(date: Date): AiracCycle {
  const index = airacCycleIndex(date);
  const effective = new Date(EPOCH_MS + index * CYCLE_MS);
  const year = effective.getUTCFullYear();
  const firstIndexOfYear = Math.ceil((Date.UTC(year, 0, 1) - EPOCH_MS) / CYCLE_MS);
  const numberInYear = index - firstIndexOfYear + 1;
  return {
    ident: `${String(year % 100).padStart(2, "0")}${String(numberInYear).padStart(2, "0")}`,
    effectiveDate: effective.toISOString().slice(0, 10),
  };
}
