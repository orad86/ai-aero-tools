// What a TAF forecasts at a given time: the prevailing conditions, and the temporary ones of the
// TEMPO and PROB groups. The base forecast and each FM or BECMG are full states in the decoded TAF,
// each ending where the next begins, except a base forecast whose BECMG starts with the TAF: that one
// ends when the change is complete. A TEMPO or PROB group holds only the elements that change.
// ICAO Annex 3, Appendix 5, 1.3-1.4: a BECMG change happens at an unspecified time in its period, so
// until it is complete both the state before it and the state after it are possible.

import {
  isTemporary,
  type DecodedTaf,
  type TafPeriod,
  type Visibility,
  type Wind,
} from "./aviation-weather";

export interface TafConditions {
  wind: Wind;
  visibility: Visibility;
  /** Lowest BKN or OVC base, or vertical visibility; null when there is no ceiling. */
  ceilingFt: number | null;
  /** Weather codes, e.g. ["-TSRA", "BR"]; empty for none (NSW). */
  weather: string[];
}

/** Only the elements the temporary groups mention. */
export type TemporaryConditions = Partial<TafConditions>;

const covers = (period: TafPeriod, atMs: number): boolean =>
  Date.parse(period.fromUtc) <= atMs && atMs < Date.parse(period.toUtc);

const weatherCodes = (weather: string | null): string[] =>
  (weather ?? "").split(/\s+/).filter((code) => code !== "" && code !== "NSW");

function prevailingOf(period: TafPeriod): TafConditions {
  const { directionDeg, isVariable, speedKt, gustKt, visibilitySm, isOrMore, ceilingFt } = period;
  return {
    wind: { directionDeg, isVariable, speedKt, gustKt },
    visibility: { visibilitySm, isOrMore },
    ceilingFt,
    weather: weatherCodes(period.weather),
  };
}

/** The possible prevailing conditions at a time: one, or two while a BECMG is under way (before, after). */
export function prevailingAt(taf: DecodedTaf, atMs: number): TafConditions[] {
  const states = taf.periods.filter((period) => !isTemporary(period));
  // The last one: a base forecast overlaps a BECMG that starts with the TAF.
  const index = states.map((period) => covers(period, atMs)).lastIndexOf(true);
  const current = states[index];
  if (!current) return [];
  const before = states[index - 1];
  const isChanging =
    current.changeCompleteUtc !== null && atMs < Date.parse(current.changeCompleteUtc);
  return before && isChanging
    ? [prevailingOf(before), prevailingOf(current)]
    : [prevailingOf(current)];
}

const strength = ({ speedKt, gustKt }: Wind): number => gustKt ?? speedKt ?? 0;

const hasCloud = (period: TafPeriod): boolean =>
  period.clouds.length > 0 || period.verticalVisibilityFt !== null;

/** The element in the worst of the groups that mention it; undefined when none does. */
function worst<T>(values: T[], rank: (value: T) => number): T | undefined {
  return values.reduce<T | undefined>(
    (found, value) => (found === undefined || rank(value) < rank(found) ? value : found),
    undefined,
  );
}

function temporaryOf(group: TafPeriod): TemporaryConditions {
  const { wind, visibility, ceilingFt, weather } = prevailingOf(group);
  return {
    ...(wind.speedKt !== null && { wind }),
    ...(visibility.visibilitySm !== null && { visibility }),
    ...(hasCloud(group) && { ceilingFt }),
    ...(group.weather !== null && { weather }),
  };
}

/** Each TEMPO and PROB group at a time, with the elements it mentions. */
export const temporaryGroupsAt = (taf: DecodedTaf, atMs: number): TemporaryConditions[] =>
  taf.periods.filter((period) => isTemporary(period) && covers(period, atMs)).map(temporaryOf);

/** The worst of the TEMPO and PROB groups at a time, element by element; null when there are none. */
export function temporaryAt(taf: DecodedTaf, atMs: number): TemporaryConditions | null {
  const groups = temporaryGroupsAt(taf, atMs);
  if (groups.length === 0) return null;
  const wind = worst(
    groups.flatMap((group) => (group.wind ? [group.wind] : [])),
    (value) => -strength(value),
  );
  const visibility = worst(
    groups.flatMap((group) => (group.visibility ? [group.visibility] : [])),
    ({ visibilitySm }) => visibilitySm ?? Infinity,
  );
  const ceilings = groups.flatMap(({ ceilingFt }) =>
    ceilingFt === undefined ? [] : [ceilingFt ?? Infinity],
  );
  const ceiling = Math.min(...ceilings);
  const weather = groups.flatMap((group) => (group.weather ? [group.weather] : []));
  return {
    ...(wind && { wind }),
    ...(visibility && { visibility }),
    ...(ceilings.length > 0 && { ceilingFt: ceiling === Infinity ? null : ceiling }),
    ...(weather.length > 0 && { weather: [...new Set(weather.flat())] }),
  };
}

/** The times within a window at which any of the TAFs changes, with the window's own start and end. */
export function changeTimes(tafs: readonly DecodedTaf[], fromMs: number, toMs: number): number[] {
  const times = tafs
    .flatMap((taf) => taf.periods)
    .flatMap(({ fromUtc, toUtc, changeCompleteUtc }) => [fromUtc, toUtc, changeCompleteUtc])
    .flatMap((time) => (time ? [Date.parse(time)] : []))
    .filter((time) => time > fromMs && time < toMs);
  return [...new Set([fromMs, ...times, toMs])].sort((first, second) => first - second);
}
