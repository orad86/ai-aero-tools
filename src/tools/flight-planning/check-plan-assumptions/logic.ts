// check_plan_assumptions: does what a flight plan depends on still hold? Every limit is the caller's.
// What can't be checked is "unknown", never "holds".

import { planData, type PlanData } from "./data";
import { checkFacilityAvailable } from "./facility-available";
import { checkNoSigmet } from "./no-sigmet";
import type { Assumption, CheckPlanAssumptionsInput } from "./schema";
import { checkRunwayWind, checkWeatherMinima } from "./taf-assumptions";
import { unknownOutcome, type AssumptionStatus, type CheckPeriod, type Outcome } from "./types";

const SOURCE =
  "TAF, SIGMETs and runways from NOAA's Aviation Weather Center (aviationweather.gov); NOTAMs from SkyLink or Notamify";

export interface AssumptionResult extends Outcome {
  type: Assumption["type"];
  /** As given; null without one. */
  label: string | null;
}

export interface PlanAssumptionsResult {
  checkedAtUtc: string;
  statusCounts: Record<AssumptionStatus, number>;
  /** One per assumption, in the order given. */
  results: AssumptionResult[];
  notes: string[];
  source: string;
}

type TimedAssumption = Exclude<Assumption, { type: "other" }>;

/** The part of the window still ahead; null when it is over. */
function periodAhead({ fromUtc, toUtc }: TimedAssumption, nowMs: number): CheckPeriod | null {
  const toMs = Date.parse(toUtc);
  return toMs > nowMs ? { fromMs: Math.max(nowMs, Date.parse(fromUtc)), toMs } : null;
}

function checkTimed(
  assumption: TimedAssumption,
  period: CheckPeriod,
  data: PlanData,
): Promise<Outcome> {
  switch (assumption.type) {
    case "weather_minima":
      return checkWeatherMinima(assumption, period, data);
    case "runway_wind":
      return checkRunwayWind(assumption, period, data);
    case "facility_available":
      return checkFacilityAvailable(assumption, period, data);
    case "no_sigmet":
      return checkNoSigmet(assumption, period, data);
  }
}

async function outcomeOf(assumption: Assumption, nowMs: number, data: PlanData): Promise<Outcome> {
  if (assumption.type === "other")
    return unknownOutcome("No data source here covers this: it has to be confirmed another way.");
  const period = periodAhead(assumption, nowMs);
  if (!period) return unknownOutcome(`The window is over: it ended at ${assumption.toUtc}.`);
  try {
    return await checkTimed(assumption, period, data);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return unknownOutcome(`Could not be checked: ${reason}`);
  }
}

function countStatuses(results: AssumptionResult[]): Record<AssumptionStatus, number> {
  const counts = { holds: 0, at_risk: 0, broken: 0, unknown: 0 };
  for (const { status } of results) counts[status] += 1;
  return counts;
}

export async function checkPlanAssumptions(
  input: CheckPlanAssumptionsInput,
): Promise<PlanAssumptionsResult> {
  const nowMs = Date.now();
  const data = planData(input);
  const results = await Promise.all(
    input.assumptions.map(async (assumption): Promise<AssumptionResult> => {
      const outcome = await outcomeOf(assumption, nowMs, data);
      return { type: assumption.type, label: assumption.label ?? null, ...outcome };
    }),
  );
  return {
    checkedAtUtc: new Date(nowMs).toISOString(),
    statusCounts: countStatuses(results),
    results,
    notes: [
      "Only the assumptions given were checked, against forecasts and notices as issued now: this is not a go / no-go decision.",
    ],
    source: SOURCE,
  };
}
