// facility_available: the NOTAMs of a location against one runway, ILS or navaid.

import { checkTime } from "../../../utils/notam/notam-relevance";
import type { Notam } from "../../airspace/get-notams/normalize";
import type { PlanData } from "./data";
import { facilityEffect, type Facility } from "./facility-effect";
import { normalizedDesignator, type FacilityAvailable } from "./schema";
import { unknownRunway, UNVERIFIED_RUNWAY } from "./taf-assumptions";
import {
  unknownOutcome,
  type AssumptionStatus,
  type CheckPeriod,
  type Evidence,
  type Outcome,
} from "./types";

const MAX_IDS_IN_NOTE = 10;

interface Finding {
  notam: Notam;
  /** Null when it only mentions the facility. */
  status: Extract<AssumptionStatus, "broken" | "at_risk"> | null;
  reason: string;
}

const KIND_NAMES: Record<Facility["kind"], string> = {
  runway: "runway",
  ils: "ILS runway",
  navaid: "navaid",
};

const nameOf = ({ kind, identifier }: Facility): string => `${KIND_NAMES[kind]} ${identifier}`;

/** What makes an outage less than certain in the window. */
function doubtsOf(notam: Notam, unread: string[], period: CheckPeriod): string[] {
  const isPastEstimate =
    notam.isEndEstimated && notam.endUtc !== null && Date.parse(notam.endUtc) < period.fromMs;
  return [
    ...unread,
    ...(isPastEstimate ? [`its estimated end, ${notam.endUtc ?? ""}, is before the window`] : []),
  ];
}

/** Null when it doesn't concern the facility, or not in the window. */
function findingOf(notam: Notam, facility: Facility, period: CheckPeriod): Finding | null {
  const effect = facilityEffect(notam, facility);
  if (effect === null) return null;
  const { mismatch, unread } = checkTime(notam, period, "the window");
  if (mismatch) return null;
  if (effect === "mentioned") return { notam, status: null, reason: "" };
  const doubts = doubtsOf(notam, unread, period);
  const what =
    effect === "out_of_use"
      ? `Puts ${nameOf(facility)} out of use`
      : `May restrict ${nameOf(facility)}`;
  return {
    notam,
    status: effect === "out_of_use" && doubts.length === 0 ? "broken" : "at_risk",
    reason: `${what}${doubts.length > 0 ? `; check its times (${doubts.join("; ")})` : ""}.`,
  };
}

const evidenceOf = ({ notam, reason }: Finding): Evidence => ({
  source: "NOTAM",
  id: notam.id,
  reason,
  text: notam.text,
});

function mentionsNote(findings: Finding[]): string[] {
  const mentions = findings.filter(({ status }) => status === null);
  const ids = [...new Set(mentions.map(({ notam }) => notam.id))];
  if (ids.length === 0) return [];
  const more =
    ids.length > MAX_IDS_IN_NOTE ? ` and ${String(ids.length - MAX_IDS_IN_NOTE)} more` : "";
  return [
    `Other NOTAMs in the window name the runway, ILS or navaid without a limitation this tool reads: ${ids.slice(0, MAX_IDS_IN_NOTE).join(", ")}${more}.`,
  ];
}

const facilityOf = ({ icao, facility, identifier }: FacilityAvailable): Facility => ({
  icao,
  kind: facility,
  identifier: facility === "navaid" ? identifier : normalizedDesignator(identifier),
});

function statusOf(decisive: Finding[], isPossiblyIncomplete: boolean): AssumptionStatus {
  if (decisive.some(({ status }) => status === "broken")) return "broken";
  if (decisive.length > 0) return "at_risk";
  return isPossiblyIncomplete ? "unknown" : "holds";
}

function summaryOf(status: AssumptionStatus, facility: Facility, decisive: Finding[]): string {
  const ids = decisive.map(({ notam }) => notam.id).join(", ");
  const name = `${nameOf(facility)} at ${facility.icao}`;
  if (status === "broken") return `NOTAMs put ${name} out of use in the window: ${ids}.`;
  if (status === "at_risk") return `NOTAMs may restrict ${name} in the window: ${ids}.`;
  return status === "holds"
    ? `No NOTAM found that puts ${name} out of use or restricts it in the window.`
    : `No NOTAM found against ${name}, but the list may be incomplete.`;
}

/** broken before at_risk. */
const bySeverity = (first: Finding, second: Finding): number =>
  Number(second.status === "broken") - Number(first.status === "broken");

export async function checkFacilityAvailable(
  assumption: FacilityAvailable,
  period: CheckPeriod,
  data: PlanData,
): Promise<Outcome> {
  const facility = facilityOf(assumption);
  const isRunway = facility.kind !== "navaid";
  const [loaded, runways] = await Promise.all([
    data.notams(facility.icao),
    isRunway ? data.runways(facility.icao) : null,
  ]);
  const missing = isRunway ? unknownRunway(facility.icao, facility.identifier, runways) : null;
  if (missing) return unknownOutcome(missing);
  const findings = loaded.notams
    .map((notam) => findingOf(notam, facility, period))
    .filter((finding) => finding !== null);
  const decisive = findings.filter(({ status }) => status !== null).sort(bySeverity);
  const status = statusOf(decisive, loaded.isPossiblyIncomplete);
  return {
    status,
    summary: summaryOf(status, facility, decisive),
    limits: [],
    evidence: decisive.map(evidenceOf),
    notes: [
      `${String(loaded.notams.length)} NOTAMs read from ${loaded.source} for ${facility.icao}.`,
      ...(isRunway
        ? runways === null
          ? [UNVERIFIED_RUNWAY]
          : []
        : [
            `NOTAMs are matched on the ident ${facility.identifier} as written, which was not verified: a wrong one finds nothing.`,
          ]),
      ...mentionsNote(findings),
      ...loaded.notes,
    ],
  };
}
