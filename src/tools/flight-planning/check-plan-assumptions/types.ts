export type AssumptionStatus = "holds" | "at_risk" | "broken" | "unknown";

/** A forecast value against a limit, at its worst within the window. */
export interface ForecastValue {
  /** Null when nothing limits: no ceiling, or visibility of 6 SM (10 km) or more. */
  value: number | null;
  /** Distance to the limit on the safe side; negative beyond it. Null with a null value. */
  margin: number | null;
  /** The part of the window it is forecast for. */
  fromUtc: string;
  toUtc: string;
}

export interface LimitCheck {
  measure: "ceiling" | "visibility" | "crosswind" | "tailwind";
  unit: "ft" | "m" | "kt";
  limit: number;
  /** The worst prevailing forecast; null when none could be compared. */
  prevailing: ForecastValue | null;
  /** The worst that may happen: TEMPO and PROB groups, and variable winds taken from the worst direction. */
  possible: ForecastValue | null;
}

export interface Evidence {
  source: "TAF" | "NOTAM" | "SIGMET";
  /** NOTAM number; null for the others. */
  id: string | null;
  /** Why it bears on the assumption; null for a TAF. */
  reason: string | null;
  /** The report as issued. */
  text: string;
}

export interface Outcome {
  status: AssumptionStatus;
  /** One sentence: what was found against what was assumed. */
  summary: string;
  /** weather_minima and runway_wind only. */
  limits: LimitCheck[];
  evidence: Evidence[];
  notes: string[];
}

export interface CheckPeriod {
  fromMs: number;
  toMs: number;
}

/** An answer without limits or evidence: what could not be checked, and why. */
export const unknownOutcome = (summary: string, notes: string[] = []): Outcome => ({
  status: "unknown",
  summary,
  limits: [],
  evidence: [],
  notes,
});
