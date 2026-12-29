// get_briefing_changes: what changed since an earlier briefing. aviationweather.gov gives the TAFs and
// SIGMETs in force at a past time, so nothing has to be stored for those; NOTAMs are compared with
// the IDs of an earlier answer. "Could not check" is never reported as "no change".

import { findBundledAirport } from "../../airspace/shared/airport-lookup";
import type { GeoPoint } from "../../../utils/geodesy";
import {
  fetchLatestMetars,
  fetchTafs,
  type DecodedTaf,
} from "../../../utils/weather/aviation-weather";
import { fetchSigmetLists, sampleRoute, type SigmetLists } from "../../../utils/weather/sigmets";
import { compareNotams, type NotamChanges } from "./notam-changes";
import { METAR_HISTORY_HR, metarIssues, tafIssues, type ReportIssue } from "./report-age";
import type { GetBriefingChangesInput, PreviousNotams } from "./schema";
import { compareSigmets, RENEWAL_DISTANCE_NM, type SigmetChanges } from "./sigmet-changes";
import { compareTafs, uncomparedTaf, type TafChange } from "./taf-changes";
import type { Unavailable } from "./types";

const DAY_MS = 86_400_000;
/** How long aviationweather.gov keeps past reports. */
const MAX_DAYS_BACK = 30;

const SOURCE =
  "TAF, METAR and SIGMETs from NOAA's Aviation Weather Center (aviationweather.gov); NOTAMs from SkyLink or Notamify";

export interface ChangeCounts {
  /** TAFs whose change isSignificant. */
  tafs: number;
  sigmets: number;
  /** After the flight filter. */
  newNotams: number;
  goneNotams: number;
}

export interface BriefingChangesResult {
  sinceUtc: string;
  checkedAtUtc: string;
  /** Null when nothing was found but something could not be compared: see unavailable and notes. */
  hasChanges: boolean | null;
  changeCounts: ChangeCounts;
  tafs: TafChange[];
  sigmets: Omit<SigmetChanges, "noAreaCount">;
  notams: NotamChanges;
  /** Every NOTAM listed now; a later call takes it as previousNotams. */
  notamIds: PreviousNotams[];
  /** METARs and TAFs that are missing or older than their issue cycle. */
  reportIssues: ReportIssue[];
  unavailable: Unavailable[];
  notes: string[];
  source: string;
}

interface Times {
  sinceMs: number;
  nowMs: number;
}

function checkedTimes(sinceUtc: string): Times {
  const nowMs = Date.now();
  const sinceMs = Date.parse(sinceUtc);
  if (sinceMs >= nowMs) {
    throw new Error(
      `sinceUtc (${sinceUtc}) must be in the past; it is ${new Date(nowMs).toISOString()} now.`,
    );
  }
  if (nowMs - sinceMs > MAX_DAYS_BACK * DAY_MS) {
    throw new Error(
      `sinceUtc (${sinceUtc}) is more than ${String(MAX_DAYS_BACK)} days ago, further back than past reports are kept.`,
    );
  }
  return { sinceMs, nowMs };
}

function failureOf(source: string, result: PromiseSettledResult<unknown>): Unavailable[] {
  if (result.status === "fulfilled") return [];
  const reason: unknown = result.reason;
  return [{ source, reason: reason instanceof Error ? reason.message : String(reason) }];
}

type TafMap = ReadonlyMap<string, DecodedTaf>;

interface ReportSection {
  tafs: TafChange[];
  reportIssues: ReportIssue[];
  unavailable: Unavailable[];
}

async function compareReports(icaos: readonly string[], times: Times): Promise<ReportSection> {
  const [previous, current, metars] = await Promise.allSettled([
    fetchTafs(icaos, new Date(times.sinceMs)),
    fetchTafs(icaos),
    fetchLatestMetars(icaos, METAR_HISTORY_HR),
  ]);
  const now: TafMap = current.status === "fulfilled" ? current.value : new Map();
  const tafs = icaos.map((icao) =>
    previous.status === "fulfilled" && current.status === "fulfilled"
      ? compareTafs(icao, { previous: previous.value.get(icao), current: now.get(icao) }, times)
      : uncomparedTaf(icao, now.get(icao)),
  );
  return {
    tafs,
    reportIssues: icaos.flatMap((icao) => [
      ...(metars.status === "fulfilled"
        ? metarIssues(icao, metars.value.get(icao), times.nowMs)
        : []),
      ...(current.status === "fulfilled" ? tafIssues(icao, now.get(icao), times.nowMs) : []),
    ]),
    unavailable: [
      ...failureOf("TAF at sinceUtc", previous),
      ...failureOf("TAF now", current),
      ...failureOf("METAR", metars),
    ],
  };
}

/** The airports' positions and the route sampled along its legs; airports without a position are named. */
async function pointsOf(
  input: GetBriefingChangesInput,
): Promise<{ points: GeoPoint[]; unknown: string[] }> {
  const airports = await Promise.all(input.icaos.map(findBundledAirport));
  const route = input.routePoints ?? input.flight?.routePoints ?? [];
  return {
    points: [...airports.filter((airport) => airport !== undefined), ...sampleRoute(route)],
    unknown: input.icaos.filter((_, index) => airports[index] === undefined),
  };
}

const sigmetFailures = (lists: SigmetLists, when: string): Unavailable[] =>
  lists.failures.map(({ format, reason }) => ({
    source: `${format === "us" ? "US" : "international"} SIGMETs ${when}`,
    reason,
  }));

interface SigmetSection {
  sigmets: SigmetChanges;
  unavailable: Unavailable[];
  notes: string[];
}

function sigmetNotes({ changes, noAreaCount }: SigmetChanges, unknown: string[]): string[] {
  return [
    ...(unknown.length > 0
      ? [
          `No position for ${unknown.join(", ")} in the bundled airport data: SIGMETs near them were not compared.`,
        ]
      : []),
    ...(noAreaCount > 0
      ? [
          `${String(noAreaCount)} SIGMETs in force worldwide have no usable area, so whether they are near is not known.`,
        ]
      : []),
    ...(changes.some(({ status }) => status === "renewed")
      ? [
          `renewed = same FIR and hazard, within ${String(RENEWAL_DISTANCE_NM)} NM of the earlier area (this tool's own rule); compare raw with previousRaw for levels and area.`,
        ]
      : []),
  ];
}

async function compareSigmetSection(
  input: GetBriefingChangesInput,
  times: Times,
): Promise<SigmetSection> {
  const [{ points, unknown }, previous, current] = await Promise.all([
    pointsOf(input),
    fetchSigmetLists(new Date(times.sinceMs)),
    fetchSigmetLists(),
  ]);
  const sigmets = compareSigmets({
    previous,
    current,
    points,
    radiusNm: input.sigmetRadiusNm,
    nowMs: times.nowMs,
  });
  return {
    sigmets,
    unavailable: [
      ...sigmetFailures(previous, "at sinceUtc"),
      ...sigmetFailures(current, "now"),
      ...unknown.map((icao) => ({
        source: `SIGMETs near ${icao}`,
        reason: "no position in the bundled airport data",
      })),
    ],
    notes: sigmetNotes(sigmets, unknown),
  };
}

function hasChangesIn(counts: ChangeCounts, isAllCompared: boolean): boolean | null {
  if (Object.values(counts).some((count) => count > 0)) return true;
  return isAllCompared ? false : null;
}

function reportNotes({ tafs, reportIssues }: ReportSection): string[] {
  const isCompared = tafs.some(({ comparedToUtc }) => comparedToUtc !== null);
  return [
    ...(isCompared
      ? [
          "TAF differences are those that meet the ICAO Annex 3 criteria for amending a TAF (Appendix 5, 1.3), within the hours both TAFs cover; hours only the new TAF covers are in its raw text.",
        ]
      : []),
    ...(reportIssues.length > 0
      ? [
          "Issue cycles are from ICAO Annex 3 (METAR hourly; TAF every 3 hours when valid under 12 hours, else every 6), plus 15 minutes for a METAR and 60 for a TAF. A station may also be closed at this hour, or issue no TAF.",
        ]
      : []),
  ];
}

export async function getBriefingChanges(
  input: GetBriefingChangesInput,
): Promise<BriefingChangesResult> {
  const times = checkedTimes(input.sinceUtc);
  const icaos = [...new Set(input.icaos)];
  const [reports, sigmetSection, notamSection] = await Promise.all([
    compareReports(icaos, times),
    compareSigmetSection({ ...input, icaos }, times),
    compareNotams({ ...input, icaos }),
  ]);
  const { noAreaCount: _noAreaCount, ...sigmets } = sigmetSection.sigmets;
  const notams = notamSection.changes;
  const changeCounts: ChangeCounts = {
    tafs: reports.tafs.filter(({ isSignificant }) => isSignificant === true).length,
    sigmets: sigmets.changes.length,
    newNotams: notams.newCount,
    goneNotams: notams.gone.length,
  };
  const unavailable = [
    ...reports.unavailable,
    ...sigmetSection.unavailable,
    ...notamSection.unavailable,
  ];
  const notamLocations = new Set([...icaos, ...(input.firIcaos ?? [])]);
  const isAllCompared =
    unavailable.length === 0 &&
    reports.tafs.every(({ isSignificant }) => isSignificant !== null) &&
    notams.comparedIcaos.length === notamLocations.size;
  return {
    sinceUtc: new Date(times.sinceMs).toISOString(),
    checkedAtUtc: new Date(times.nowMs).toISOString(),
    hasChanges: hasChangesIn(changeCounts, isAllCompared),
    changeCounts,
    tafs: reports.tafs,
    sigmets,
    notams,
    notamIds: notamSection.notamIds,
    reportIssues: reports.reportIssues,
    unavailable,
    notes: [...reportNotes(reports), ...sigmetSection.notes, ...notamSection.notes],
    source: SOURCE,
  };
}
