// SIGMETs near the caller's points then against now. A SIGMET is valid for at most 4 hours (6 for
// volcanic ash and tropical cyclones; ICAO Annex 3, 7.1.3), so a hazard that lasts is a chain of
// them: one with the same FIR and hazard nearby counts as the renewal of the earlier one.

import type { GeoPoint } from "../../../utils/geodesy";
import {
  distanceToAreaNm,
  sigmetsNear,
  type NearbySigmet,
  type SigmetLists,
} from "../../../utils/weather/sigmets";

/** How far apart two areas may be for the later SIGMET to count as the renewal (this tool's own value). */
export const RENEWAL_DISTANCE_NM = 100;

export type SigmetStatus = "new" | "renewed" | "ended" | "expired";

export interface SigmetChange {
  /**
   * new; renewed (a later one for the same FIR and hazard); ended (gone before its end time);
   * expired (its time passed with no renewal within the radius).
   */
  status: SigmetStatus;
  fir: string | null;
  hazard: string;
  qualifier: string | null;
  baseFt: number | null;
  topFt: number | null;
  validFromUtc: string;
  validToUtc: string;
  distanceNm: number;
  raw: string;
  /** renewed only: the SIGMET it follows. */
  previousRaw: string | null;
}

export interface SigmetChanges {
  changes: SigmetChange[];
  unchangedCount: number;
  /** SIGMETs in force now without a usable area, so not checked against the points. */
  noAreaCount: number;
}

const NAMED_HAZARDS = new Set(["VA", "TC"]);

/** Nearest first, each text once: the source repeats one for each of its areas. */
function nearby(sigmets: SigmetLists["sigmets"], points: readonly GeoPoint[], radiusNm: number) {
  const seen = new Set<string>();
  return sigmetsNear(sigmets, points, radiusNm).filter(({ raw }) => {
    if (seen.has(raw)) return false;
    seen.add(raw);
    return true;
  });
}

const areAreasClose = (first: NearbySigmet, second: NearbySigmet): boolean =>
  first.area.some((point) => distanceToAreaNm(point, second.area) <= RENEWAL_DISTANCE_NM) ||
  second.area.some((point) => distanceToAreaNm(point, first.area) <= RENEWAL_DISTANCE_NM);

function isRenewal(earlier: NearbySigmet, later: NearbySigmet): boolean {
  if (earlier.format !== later.format || earlier.fir !== later.fir) return false;
  if (earlier.hazard !== later.hazard) return false;
  return NAMED_HAZARDS.has(later.hazard)
    ? earlier.qualifier === later.qualifier
    : areAreasClose(earlier, later);
}

const changeOf = (
  status: SigmetStatus,
  sigmet: NearbySigmet,
  previousRaw: string | null = null,
): SigmetChange => ({
  status,
  fir: sigmet.fir,
  hazard: sigmet.hazard,
  qualifier: sigmet.qualifier,
  baseFt: sigmet.baseFt,
  topFt: sigmet.topFt,
  validFromUtc: sigmet.validFromUtc,
  validToUtc: sigmet.validToUtc,
  distanceNm: sigmet.distanceNm,
  raw: sigmet.raw,
  previousRaw,
});

export interface SigmetComparison {
  previous: SigmetLists;
  current: SigmetLists;
  points: readonly GeoPoint[];
  radiusNm: number;
  nowMs: number;
}

/** Compares the lists that loaded both times; a format missing from either is left out. */
export function compareSigmets(comparison: SigmetComparison): SigmetChanges {
  const { previous, current, points, radiusNm, nowMs } = comparison;
  const failed = new Set([...previous.failures, ...current.failures].map(({ format }) => format));
  const near = ({ sigmets }: SigmetLists) =>
    nearby(
      sigmets.filter(({ format }) => !failed.has(format)),
      points,
      radiusNm,
    );
  const before = near(previous);
  const after = near(current);
  const textsBefore = new Set(before.map(({ raw }) => raw));
  const textsAfter = new Set(after.map(({ raw }) => raw));
  const goneBefore = before.filter(({ raw }) => !textsAfter.has(raw));
  const followed = new Set<string>();
  const appeared = after
    .filter(({ raw }) => !textsBefore.has(raw))
    .map((sigmet) => {
      const earlier = goneBefore.filter((candidate) => isRenewal(candidate, sigmet));
      const match = earlier.find(({ raw }) => !followed.has(raw)) ?? earlier[0];
      if (!match) return changeOf("new", sigmet);
      followed.add(match.raw);
      return changeOf("renewed", sigmet, match.raw);
    });
  const gone = goneBefore
    .filter(({ raw }) => !followed.has(raw))
    .map((sigmet) => changeOf(Date.parse(sigmet.validToUtc) > nowMs ? "ended" : "expired", sigmet));
  return {
    changes: [...appeared, ...gone],
    unchangedCount: after.length - appeared.length,
    noAreaCount: current.sigmets.filter(({ area }) => area.length < 3).length,
  };
}
