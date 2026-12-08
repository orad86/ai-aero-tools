// Axis ranges and round tick steps for the profile chart.

/** Steps of 1, 2 or 5 times a power of ten. */
const NICE_FACTORS = [1, 2, 5];

/** A round step that splits the span into about `count` parts. */
export function niceStep(span: number, count: number): number {
  const raw = span / count;
  if (raw <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const factor = NICE_FACTORS.find((candidate) => candidate * power >= raw) ?? 10;
  return factor * power;
}

export interface Axis {
  min: number;
  max: number;
  step: number;
}

/** From a round value at or below min to one at or above max, in round steps; never empty. */
export function axisOf(min: number, max: number, tickCount: number): Axis {
  const step = niceStep(Math.max(max - min, 1), tickCount);
  const low = Math.floor(min / step) * step;
  const high = Math.ceil(max / step) * step;
  return { min: low, max: high > low ? high : low + step, step };
}

/** The tick values of an axis. */
export function ticksOf(axis: Axis): number[] {
  const count = Math.round((axis.max - axis.min) / axis.step);
  return Array.from({ length: count + 1 }, (_, index) => axis.min + index * axis.step);
}
