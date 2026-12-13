// 14 CFR Part 117 limits, as eCFR publishes them (Title 14, read 2026-12-13): Table A (flight time,
// unaugmented), Table B (unaugmented flight duty period), Table C (augmented flight duty period),
// 117.11(a) augmented flight time, 117.23 cumulative limits and 117.25 rest. Hours.

/** A row of a table: applies from `fromHhmm` (acclimated local time, HHMM as a number) on. */
interface Row<T> {
  fromHhmm: number;
  limits: T;
}

/** Table A to Part 117: maximum flight time, unaugmented, by time of report. */
export const TABLE_A: readonly Row<number>[] = [
  { fromHhmm: 0, limits: 8 },
  { fromHhmm: 500, limits: 9 },
  { fromHhmm: 2000, limits: 8 },
];

/** Table B to Part 117: maximum FDP, unaugmented, by scheduled start and flight segments (1 … 7+). */
export const TABLE_B: readonly Row<readonly number[]>[] = [
  { fromHhmm: 0, limits: [9, 9, 9, 9, 9, 9, 9] },
  { fromHhmm: 400, limits: [10, 10, 10, 10, 9, 9, 9] },
  { fromHhmm: 500, limits: [12, 12, 12, 12, 11.5, 11, 10.5] },
  { fromHhmm: 600, limits: [13, 13, 12, 12, 11.5, 11, 10.5] },
  { fromHhmm: 700, limits: [14, 14, 13, 13, 12.5, 12, 11.5] },
  { fromHhmm: 1200, limits: [13, 13, 13, 13, 12.5, 12, 11.5] },
  { fromHhmm: 1300, limits: [12, 12, 12, 12, 11.5, 11, 10.5] },
  { fromHhmm: 1700, limits: [12, 12, 11, 11, 10, 9, 9] },
  { fromHhmm: 2200, limits: [11, 11, 10, 10, 9, 9, 9] },
  { fromHhmm: 2300, limits: [10, 10, 10, 9, 9, 9, 9] },
];

/** Table C to Part 117: maximum FDP, augmented, by scheduled start; [class 1, 2, 3] × [3, 4 pilots]. */
export const TABLE_C: readonly Row<Readonly<Record<1 | 2 | 3, readonly [number, number]>>>[] = [
  { fromHhmm: 0, limits: { 1: [15, 17], 2: [14, 15.5], 3: [13, 13.5] } },
  { fromHhmm: 600, limits: { 1: [16, 18.5], 2: [15, 16.5], 3: [14, 14.5] } },
  { fromHhmm: 700, limits: { 1: [17, 19], 2: [16.5, 18], 3: [15, 15.5] } },
  { fromHhmm: 1300, limits: { 1: [16, 18.5], 2: [15, 16.5], 3: [14, 14.5] } },
  { fromHhmm: 1700, limits: { 1: [15, 17], 2: [14, 15.5], 3: [13, 13.5] } },
];

/** 117.11(a)(2)-(3): maximum flight time with a 3- and a 4-pilot flightcrew. */
export const AUGMENTED_FLIGHT_TIME_HR = { 3: 13, 4: 17 } as const;

/** 117.13(b)(1) and 117.17(b)(1): reduction when the flightcrew member is not acclimated. */
export const NOT_ACCLIMATED_REDUCTION_HR = 0.5;

/** 117.17(d): most flight segments in an augmented FDP. */
export const MAX_AUGMENTED_SEGMENTS = 3;

/** 117.23(b) and (c): cumulative flight time and FDP limits. */
export const CUMULATIVE_LIMITS_HR = {
  flightTimeLast672Hours: 100,
  flightTimeLast365Days: 1000,
  fdpLast168Hours: 60,
  fdpLast672Hours: 190,
} as const;

/** 117.25(e): rest immediately before the FDP; 117.25(b): 30 consecutive hours in the past 168. */
export const REST_LIMITS_HR = { beforeFdp: 10, inLast168Hours: 30 } as const;

/** The row in force at `hhmm`: the last whose start is not after it. */
export function rowAt<T>(rows: readonly Row<T>[], hhmm: number): T {
  const started = rows.filter((candidate) => candidate.fromHhmm <= hhmm);
  const row = started[started.length - 1] ?? rows[0];
  if (!row) throw new Error("empty Part 117 table");
  return row.limits;
}
