// Compares one NOTAM with one flight. It is dropped only when its time, position or level can't
// match the flight's, margins included; a NOTAM filed for one of the flight's airports only on time.
// What the NOTAM doesn't say, or says in a form not read here, never drops it: it is "not_ruled_out".

import type { GeoPoint } from "../geodesy";
import type { FlightPath, PathSample, Period } from "./flight-path";
import type { NotamCategory } from "./notam-category";
import { distanceToNotam, notamLevelsFt } from "./notam-extent";
import type { NotamGeo } from "./notam-parser";
import { isScheduleActive } from "./notam-schedule";

/** Most important first. */
export const NOTAM_RELEVANCES = [
  "airport_outage",
  "affects_route",
  "not_ruled_out",
  "other",
] as const;
export type NotamRelevance = (typeof NOTAM_RELEVANCES)[number];

export interface ComparableNotam {
  location: string | null;
  qcode: string | null;
  category: NotamCategory;
  startUtc: string | null;
  endUtc: string | null;
  isEndEstimated: boolean;
  schedule: string | null;
  text: string;
  geo: NotamGeo | null;
}

export type NotamAssessment =
  | { isDropped: true; reason: string }
  | { isDropped: false; relevance: NotamRelevance; reason: string };

/** Q-code subject groups that matter en route: A airspace, G GNSS, N navaids, R restrictions, W warnings. */
const ROUTE_SUBJECTS = new Set(["A", "G", "N", "R", "W"]);
const CHECKLIST_SUBJECT = "K";

const subjectGroup = (qcode: string | null): string => qcode?.toUpperCase().charAt(1) ?? "";
const drop = (reason: string): NotamAssessment => ({ isDropped: true, reason });
const keep = (relevance: NotamRelevance, reason: string): NotamAssessment => ({
  isDropped: false,
  relevance,
  reason,
});

const utc = (ms: number): string => `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")}Z`;
const feet = (value: number): string => {
  if (value === Infinity) return "no upper limit";
  return value <= 0 ? "the surface" : `${Math.round(value).toLocaleString("en-US")} ft`;
};

/** "2026-12-30 05:00Z to 07:00Z", with the second date only when it differs. */
export function periodText({ fromMs, toMs }: Period): string {
  const [from, to] = [utc(fromMs), utc(toMs)];
  return `${from} to ${from.slice(0, 10) === to.slice(0, 10) ? to.slice(11) : to}`;
}

const levelsText = ({ lowest, highest }: { lowest: number; highest: number }): string =>
  lowest === highest ? feet(lowest) : `${feet(lowest)} to ${feet(highest)}`;

export type TimedNotam = Pick<
  ComparableNotam,
  "startUtc" | "endUtc" | "isEndEstimated" | "schedule"
>;

export interface TimeCheck {
  /** Why it is not active in the period; null when it is or may be. */
  mismatch: string | null;
  /** What could not be read about its times. */
  unread: string[];
}

/** B) and C). An estimated end is no end, and a missing start may be any time. */
const validityOf = ({ startUtc, endUtc, isEndEstimated }: TimedNotam): Period => ({
  fromMs: startUtc ? Date.parse(startUtc) : -Infinity,
  toMs: endUtc && !isEndEstimated ? Date.parse(endUtc) : Infinity,
});

/** Its B) to C) validity and D) schedule against the period, which the reasons call `when`. */
export function checkTime(notam: TimedNotam, period: Period, when: string): TimeCheck {
  const { fromMs: startMs, toMs: endMs } = validityOf(notam);
  if (startMs > period.toMs)
    return { mismatch: `Starts ${utc(startMs)}, after ${when}.`, unread: [] };
  if (endMs < period.fromMs) return { mismatch: `Ends ${utc(endMs)}, before ${when}.`, unread: [] };
  const unread = notam.startUtc ? [] : ["no start time"];
  if (notam.schedule === null) return { mismatch: null, unread };
  const isActive = isScheduleActive(notam.schedule, {
    fromMs: Math.max(period.fromMs, startMs),
    toMs: Math.min(period.toMs, endMs),
  });
  if (isActive === false)
    return { mismatch: `Schedule ${notam.schedule} is not active during ${when}.`, unread };
  if (isActive === null) unread.push(`schedule ${notam.schedule} not read`);
  return { mismatch: null, unread };
}

function assessAirportNotam(notam: ComparableNotam, path: FlightPath): NotamAssessment {
  const { mismatch, unread } = checkTime(notam, path.period, "the flight");
  if (mismatch) return drop(mismatch);
  const doubts = unread.length > 0 ? `; check its times (${unread.join("; ")})` : "";
  const airport = notam.location ?? "";
  return notam.category === "critical"
    ? keep("airport_outage", `Closure or outage at ${airport} during the flight${doubts}.`)
    : keep("other", `Filed for ${airport}, valid during the flight${doubts}.`);
}

interface Encounter {
  /** Where the flight comes within reach; every sample when the position is unknown. */
  samples: PathSample[];
  nearestNm: number | null;
}

function encounterOf(notam: ComparableNotam, path: FlightPath): Encounter {
  const distanceTo = distanceToNotam(notam.geo);
  if (!distanceTo) return { samples: path.samples, nearestNm: null };
  let nearestNm = Infinity;
  const samples = path.samples.filter((sample: GeoPoint) => {
    const distance = distanceTo(sample);
    nearestNm = Math.min(nearestNm, distance);
    return distance <= path.reachNm;
  });
  return { samples, nearestNm };
}

function periodOf(samples: readonly PathSample[]): Period {
  return samples.reduce<Period>(
    (period, { fromMs, toMs }) => ({
      fromMs: Math.min(period.fromMs, fromMs),
      toMs: Math.max(period.toMs, toMs),
    }),
    { fromMs: Infinity, toMs: -Infinity },
  );
}

/** Why its levels are not the flight's where they meet; null when they may be. */
function levelMismatch(
  notam: ComparableNotam,
  path: FlightPath,
  samples: readonly PathSample[],
): string | null {
  const { lowest, highest } = notamLevelsFt(notam);
  const flightLowest = samples.some((sample) => sample.isAnyLevel) ? 0 : path.enrouteFt.lowest;
  if (lowest <= path.enrouteFt.highest && highest >= flightLowest) return null;
  return `Level: ${levelsText({ lowest, highest })}, the flight there is between ${feet(flightLowest)} and ${feet(path.enrouteFt.highest)}.`;
}

function assessRouteNotam(notam: ComparableNotam, path: FlightPath): NotamAssessment {
  const whole = checkTime(notam, path.period, "the flight");
  if (whole.mismatch) return drop(whole.mismatch);
  const { samples, nearestNm } = encounterOf(notam, path);
  if (samples.length === 0)
    return drop(
      `Position: ${String(Math.round(nearestNm ?? 0))} NM from the route at its nearest (corridor ${String(path.corridorNm)} NM).`,
    );
  const level = levelMismatch(notam, path, samples);
  if (level) return drop(level);
  const passing = periodOf(samples);
  const passingText = periodText(passing);
  const { mismatch, unread } = checkTime(notam, passing, `the flight's passage (${passingText})`);
  if (mismatch) return drop(mismatch);
  if (subjectGroup(notam.qcode) === CHECKLIST_SUBJECT) return keep("other", "Checklist.");
  if (nearestNm === null) unread.unshift("no position given");
  if (unread.length > 0) return keep("not_ruled_out", `Can't rule out: ${unread.join("; ")}.`);
  const relevance = ROUTE_SUBJECTS.has(subjectGroup(notam.qcode)) ? "affects_route" : "other";
  return keep(
    relevance,
    `On or near the route, ${levelsText(notamLevelsFt(notam))}, valid when the flight passes (${passingText}).`,
  );
}

export function assessNotam(
  notam: ComparableNotam,
  path: FlightPath,
  airportIcaos: ReadonlySet<string>,
): NotamAssessment {
  return notam.location !== null && airportIcaos.has(notam.location)
    ? assessAirportNotam(notam, path)
    : assessRouteNotam(notam, path);
}
