import type { CalculateE6bInput, E6bCalculation } from "./schema";

/** The value of `field`, or an actionable error naming the calculation and an example. */
export function requireInput<K extends keyof CalculateE6bInput>(
  input: CalculateE6bInput,
  field: K,
  example: number,
): NonNullable<CalculateE6bInput[K]> {
  const value = input[field];
  if (value === undefined) {
    throw new Error(`${input.calculation} needs ${field}. Example: ${field}: ${String(example)}`);
  }
  return value;
}

/** QNH in hPa from qnhHpa or qnhInHg. */
export function requireQnhHpa(
  input: CalculateE6bInput,
  inhgToHpa: (inHg: number) => number,
): number {
  if (input.qnhHpa !== undefined) return input.qnhHpa;
  if (input.qnhInHg !== undefined) return inhgToHpa(input.qnhInHg);
  throw new Error(
    `${input.calculation} needs qnhHpa or qnhInHg. Example: qnhHpa: 1013.25 or qnhInHg: 29.92`,
  );
}

export type ModeHandler = (
  input: CalculateE6bInput,
) => Record<string, unknown> & { explanation: string };
export type ModeTable = Record<E6bCalculation, ModeHandler>;
