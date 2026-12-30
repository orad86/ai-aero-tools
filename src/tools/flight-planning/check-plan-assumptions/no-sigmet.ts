// no_sigmet: SIGMETs on a route at a level and time.

import { periodText } from "../../../utils/notam/notam-relevance";
import {
  sampleRoute,
  sigmetsNear,
  type NearbySigmet,
  type SigmetLists,
} from "../../../utils/weather/sigmets";
import type { PlanData } from "./data";
import type { NoSigmet } from "./schema";
import type { AssumptionStatus, CheckPeriod, Evidence, Outcome } from "./types";

const HOUR_MS = 3_600_000;
/** SIGMETs are issued at most this long before they start (ICAO Annex 3, 7.1.6; 12 hours for volcanic ash and tropical cyclones). */
const SIGMET_LEAD_HR = 4;

type LevelMatch = "on_level" | "level_unknown" | "off_level";

function levelMatch(sigmet: NearbySigmet, { altitudeFt, verticalMarginFt }: NoSigmet): LevelMatch {
  if (sigmet.baseFt === null && sigmet.topFt === null) return "level_unknown";
  const isBelowTop = altitudeFt - verticalMarginFt <= (sigmet.topFt ?? Infinity);
  const isAboveBase = altitudeFt + verticalMarginFt >= (sigmet.baseFt ?? 0);
  return isBelowTop && isAboveBase ? "on_level" : "off_level";
}

interface Finding {
  sigmet: NearbySigmet;
  /** null: valid now, but over before the window. */
  status: Extract<AssumptionStatus, "broken" | "at_risk"> | null;
}

const validityOf = (sigmet: NearbySigmet): CheckPeriod => ({
  fromMs: Date.parse(sigmet.validFromUtc),
  toMs: Date.parse(sigmet.validToUtc),
});

function findingOf(sigmet: NearbySigmet, assumption: NoSigmet, period: CheckPeriod): Finding[] {
  const level = levelMatch(sigmet, assumption);
  const { fromMs, toMs } = validityOf(sigmet);
  if (level === "off_level" || fromMs > period.toMs) return [];
  if (toMs < period.fromMs) return [{ sigmet, status: null }];
  return [{ sigmet, status: level === "on_level" ? "broken" : "at_risk" }];
}

/** The source repeats a SIGMET for each of its areas; the nearest is kept. */
function uniqueByText(sigmets: NearbySigmet[]): NearbySigmet[] {
  const seen = new Set<string>();
  return sigmets.filter(({ raw }) => !seen.has(raw) && seen.add(raw));
}

const REASONS: Record<"broken" | "at_risk" | "over", string> = {
  broken: "At this level in the window",
  at_risk: "In the window; its levels are not given",
  over: "Ends before the window; it may be renewed",
};

const evidenceOf = ({ sigmet, status }: Finding): Evidence => ({
  source: "SIGMET",
  id: null,
  reason: `${REASONS[status ?? "over"]}: ${[sigmet.qualifier, sigmet.hazard].filter(Boolean).join(" ")}, ${String(sigmet.distanceNm)} NM from the route, valid ${periodText(validityOf(sigmet))}.`,
  text: sigmet.raw,
});

/** Why an empty answer doesn't mean there will be none; empty when it does. */
function gapsOf(findings: Finding[], lists: SigmetLists, period: CheckPeriod): string[] {
  const horizonMs = Date.now() + SIGMET_LEAD_HR * HOUR_MS;
  return [
    ...lists.failures.map(
      ({ format, reason }) =>
        `The ${format === "us" ? "US" : format} SIGMET list failed: ${reason}`,
    ),
    ...(period.toMs > horizonMs
      ? [
          `SIGMETs are issued at most ${String(SIGMET_LEAD_HR)} hours ahead (ICAO Annex 3, 7.1.6), so later hours can't be checked yet`,
        ]
      : []),
    ...(findings.length > 0 ? ["A SIGMET there ends before the window and may be renewed"] : []),
  ];
}

function statusOf(findings: Finding[], gaps: string[]): AssumptionStatus {
  if (findings.some(({ status }) => status === "broken")) return "broken";
  if (findings.some(({ status }) => status === "at_risk")) return "at_risk";
  return gaps.length > 0 ? "unknown" : "holds";
}

function summaryOf(status: AssumptionStatus, findings: Finding[], gaps: string[]): string {
  const count = findings.filter((finding) => finding.status !== null).length;
  if (status === "holds") return "No SIGMET listed on the route at this level in the window.";
  if (status === "unknown")
    return `No SIGMET listed on the route at this level in the window, but: ${gaps.join(". ")}.`;
  return `${String(count)} SIGMET${count === 1 ? "" : "s"} on the route in the window${status === "broken" ? " at this level" : ", with no levels given"}.`;
}

export async function checkNoSigmet(
  assumption: NoSigmet,
  period: CheckPeriod,
  data: PlanData,
): Promise<Outcome> {
  const lists = await data.sigmets();
  const { corridorNm, altitudeFt, verticalMarginFt } = assumption;
  const near = sigmetsNear(lists.sigmets, sampleRoute(assumption.routePoints), corridorNm);
  const findings = uniqueByText(near).flatMap((sigmet) => findingOf(sigmet, assumption, period));
  const gaps = gapsOf(findings, lists, period);
  const status = statusOf(findings, gaps);
  const noAreaCount = lists.sigmets.filter(({ area }) => area.length < 3).length;
  return {
    status,
    summary: summaryOf(status, findings, gaps),
    limits: [],
    evidence: findings.map(evidenceOf),
    notes: [
      `Checked within ${String(corridorNm)} NM of the route, ${String(altitudeFt)} ft ± ${String(verticalMarginFt)} ft, for the whole route over the whole window (corridorNm and verticalMarginFt are this tool's own defaults). Climb and descent pass lower levels: check them as separate assumptions.`,
      ...(noAreaCount > 0
        ? [
            `${String(noAreaCount)} SIGMETs worldwide have no usable area, so whether they are on the route is not known.`,
          ]
        : []),
    ],
  };
}
