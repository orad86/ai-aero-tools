// The TAF in force then against the one in force now, over the hours both cover from now on. Only
// differences that meet the ICAO Annex 3 change criteria (change-criteria.ts) are listed; both raw
// texts are returned for the rest.

import type { DecodedTaf } from "../../../utils/weather/aviation-weather";
import {
  changeTimes,
  prevailingAt,
  temporaryAt,
  type TafConditions,
} from "../../../utils/weather/taf-window";
import { visibilityM } from "../../../utils/weather/visibility";
import {
  isCeilingChange,
  isVisibilityChange,
  isWeatherChange,
  isWindChange,
} from "./change-criteria";

export type TafStatus =
  "unchanged" | "reissued" | "amended" | "cancelled" | "new" | "missing" | "none" | "not_compared";

type Element = "wind" | "visibility" | "ceiling" | "weather";

export interface TafDifference {
  fromUtc: string;
  toUtc: string;
  /** "temporary" is what the TEMPO and PROB groups forecast; a TAF without one shows its prevailing forecast. */
  kind: "prevailing" | "temporary";
  element: Element;
  /** What each TAF forecasts; "A or B" while a BECMG change is under way. */
  previous: string;
  current: string;
}

export interface TafChange {
  icao: string;
  status: TafStatus;
  /** True for a new, missing or cancelled TAF and when differences is not empty; null when the two could not be compared. */
  isSignificant: boolean | null;
  previousIssuedAtUtc: string | null;
  currentIssuedAtUtc: string | null;
  /** The hours compared; null when nothing was. */
  comparedFromUtc: string | null;
  comparedToUtc: string | null;
  differences: TafDifference[];
  /** Null when there is none, or when the TAF is unchanged (see currentRaw). */
  previousRaw: string | null;
  currentRaw: string | null;
}

function windText({ wind }: TafConditions): string {
  if (wind.speedKt === null) return "not given";
  const direction = wind.directionDeg === null ? "variable" : `${String(wind.directionDeg)}°`;
  const gust = wind.gustKt === null ? "" : ` gusting ${String(wind.gustKt)} kt`;
  return `${direction} ${String(wind.speedKt)} kt${gust}`;
}

function visibilityText({ visibility }: TafConditions): string {
  const metres = visibilityM(visibility);
  if (metres === null) return "not given";
  return metres === Infinity ? "6 SM (10 km) or more" : `${String(metres)} m`;
}

interface Comparison {
  isChange: (before: TafConditions, after: TafConditions) => boolean;
  text: (conditions: TafConditions) => string;
}

const COMPARISONS: Record<Element, Comparison> = {
  wind: { isChange: (before, after) => isWindChange(before.wind, after.wind), text: windText },
  visibility: {
    isChange: (before, after) => isVisibilityChange(before.visibility, after.visibility),
    text: visibilityText,
  },
  ceiling: {
    isChange: (before, after) => isCeilingChange(before.ceilingFt, after.ceilingFt),
    text: ({ ceilingFt }) => (ceilingFt === null ? "no ceiling" : `${String(ceilingFt)} ft`),
  },
  weather: {
    isChange: (before, after) => isWeatherChange(before.weather, after.weather),
    text: ({ weather }) => (weather.length === 0 ? "none" : weather.join(" ")),
  },
};
const ELEMENTS = Object.keys(COMPARISONS) as Element[];
const FIELD_OF = {
  wind: "wind",
  visibility: "visibility",
  ceiling: "ceilingFt",
  weather: "weather",
} as const satisfies Record<Element, keyof TafConditions>;

type Found = Pick<TafDifference, "kind" | "element" | "previous" | "current">;

/** A change only when no possible state of one TAF matches a possible state of the other. */
function differenceIn(
  element: Element,
  before: TafConditions[],
  after: TafConditions[],
): Pick<Found, "previous" | "current"> | null {
  const { isChange, text } = COMPARISONS[element];
  if (before.length === 0 || after.length === 0) return null;
  if (!before.every((first) => after.every((second) => isChange(first, second)))) return null;
  const textOf = (states: TafConditions[]) => [...new Set(states.map(text))].join(" or ");
  return { previous: textOf(before), current: textOf(after) };
}

/** The prevailing states with what the temporary groups change laid over them. */
function withTemporary(taf: DecodedTaf, atMs: number) {
  const temporary = temporaryAt(taf, atMs);
  return {
    mentions: (element: Element) => temporary !== null && FIELD_OF[element] in temporary,
    states: prevailingAt(taf, atMs).map((state) => ({ ...state, ...temporary })),
  };
}

function differencesAt(previous: DecodedTaf, current: DecodedTaf, atMs: number): Found[] {
  const before = withTemporary(previous, atMs);
  const after = withTemporary(current, atMs);
  return ELEMENTS.flatMap((element): Found[] => {
    const prevailing = differenceIn(
      element,
      prevailingAt(previous, atMs),
      prevailingAt(current, atMs),
    );
    const isTemporary = before.mentions(element) || after.mentions(element);
    const temporary = isTemporary ? differenceIn(element, before.states, after.states) : null;
    return [
      ...(prevailing ? [{ kind: "prevailing" as const, element, ...prevailing }] : []),
      ...(temporary ? [{ kind: "temporary" as const, element, ...temporary }] : []),
    ];
  });
}

const iso = (timeMs: number) => new Date(timeMs).toISOString();

const isSame = (first: Found, second: Found) =>
  first.kind === second.kind &&
  first.element === second.element &&
  first.previous === second.previous &&
  first.current === second.current;

/** Differences over a window; one that goes on through several intervals is listed once. */
export function tafDifferences(
  previous: DecodedTaf,
  current: DecodedTaf,
  window: { fromMs: number; toMs: number },
): TafDifference[] {
  const times = changeTimes([previous, current], window.fromMs, window.toMs);
  const differences: TafDifference[] = [];
  for (const [index, startMs] of times.slice(0, -1).entries()) {
    const fromUtc = iso(startMs);
    const toUtc = iso(times[index + 1] ?? window.toMs);
    for (const found of differencesAt(previous, current, startMs)) {
      const running = differences.find((item) => item.toUtc === fromUtc && isSame(item, found));
      if (running) running.toUtc = toUtc;
      else differences.push({ fromUtc, toUtc, ...found });
    }
  }
  return differences;
}

const isCancelled = (taf: DecodedTaf) => /\bCNL\b/.test(taf.raw);

/** The TAF, unless it is a NIL report or its validity has passed. */
const usable = (taf: DecodedTaf | undefined, atMs: number): DecodedTaf | null =>
  taf && !/\bNIL\b/.test(taf.raw) && Date.parse(taf.validToUtc) > atMs ? taf : null;

function statusOf(previous: DecodedTaf | null, current: DecodedTaf | null): TafStatus {
  if (!current) return previous ? "missing" : "none";
  if (previous?.raw === current.raw) return "unchanged";
  if (isCancelled(current)) return "cancelled";
  if (!previous || isCancelled(previous)) return "new";
  return /^TAF (AMD|COR)\b/.test(current.raw) ? "amended" : "reissued";
}

const IS_ALWAYS_SIGNIFICANT: Partial<Record<TafStatus, boolean>> = {
  unchanged: false,
  none: false,
  new: true,
  missing: true,
  cancelled: true,
};

export interface TafPair {
  previous: DecodedTaf | undefined;
  current: DecodedTaf | undefined;
}

/** The hours from now on that both TAFs cover; null when there are none. */
function commonWindow(previous: DecodedTaf, current: DecodedTaf, nowMs: number) {
  const starts = [previous.validFromUtc, current.validFromUtc].map((time) => Date.parse(time));
  const ends = [previous.validToUtc, current.validToUtc].map((time) => Date.parse(time));
  const window = { fromMs: Math.max(nowMs, ...starts), toMs: Math.min(...ends) };
  return window.fromMs < window.toMs ? window : null;
}

type Compared = Pick<
  TafChange,
  "isSignificant" | "comparedFromUtc" | "comparedToUtc" | "differences"
>;

function comparedOver(previous: DecodedTaf, current: DecodedTaf, nowMs: number): Compared {
  const window = commonWindow(previous, current, nowMs);
  const differences = window ? tafDifferences(previous, current, window) : [];
  return {
    isSignificant: window && differences.length > 0,
    comparedFromUtc: window && iso(window.fromMs),
    comparedToUtc: window && iso(window.toMs),
    differences,
  };
}

const notComparedOver = (status: TafStatus): Compared => ({
  isSignificant: IS_ALWAYS_SIGNIFICANT[status] ?? null,
  comparedFromUtc: null,
  comparedToUtc: null,
  differences: [],
});

const reportsOf = (previous: DecodedTaf | null, current: DecodedTaf | null) => ({
  previousIssuedAtUtc: previous?.issuedAtUtc ?? null,
  currentIssuedAtUtc: current?.issuedAtUtc ?? null,
  previousRaw: previous && previous.raw !== current?.raw ? previous.raw : null,
  currentRaw: current?.raw ?? null,
});

export function compareTafs(
  icao: string,
  tafs: TafPair,
  times: { sinceMs: number; nowMs: number },
): TafChange {
  const previous = usable(tafs.previous, times.sinceMs);
  const current = usable(tafs.current, times.nowMs);
  const status = statusOf(previous, current);
  const isReplaced = status === "reissued" || status === "amended";
  return {
    icao,
    status,
    ...(previous && current && isReplaced
      ? comparedOver(previous, current, times.nowMs)
      : notComparedOver(status)),
    ...reportsOf(previous, current),
  };
}

/** For when one of the two TAF lists failed to load; the current TAF is still given. */
export const uncomparedTaf = (icao: string, current: DecodedTaf | undefined): TafChange => ({
  icao,
  status: "not_compared",
  ...notComparedOver("not_compared"),
  ...reportsOf(null, current ?? null),
});
