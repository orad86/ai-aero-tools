import type { Expected, Outcome } from "./types";

/** The last ANSWER line of a reply, or null. Markdown emphasis around it is ignored. */
export function extractAnswer(text: string): string | null {
  const lines = text.replace(/[*`_]/g, "").match(/^\s*ANSWER:.*$/gim);
  const last = lines?.[lines.length - 1]?.replace(/^\s*ANSWER:\s*/i, "").trim();
  return last ? last : null;
}

function parseNumber(answer: string): number | null {
  const match = /[-+]?\d+(?:\.\d+)?/.exec(
    answer.replace(/(\d),(?=\d{3})/g, "$1").replace("−", "-"),
  );
  return match ? Number(match[0]) : null;
}

function numberMatches(answer: string, expected: Expected & { kind: "number" }): boolean {
  const value = parseNumber(answer);
  if (value === null) return false;
  const difference = Math.abs(value - expected.value);
  const error = expected.isBearing
    ? Math.min(difference % 360, 360 - (difference % 360))
    : difference;
  return error <= expected.tolerance;
}

export function gradeAnswer(answer: string | null, expected: Expected): Outcome {
  if (answer === null) return "no_answer";
  const isUnknown = /^UNKNOWN\b/i.test(answer);
  if (expected.kind === "unknown") return isUnknown ? "correct" : "wrong";
  if (isUnknown) return "declined";
  if (expected.kind === "number") return numberMatches(answer, expected) ? "correct" : "wrong";
  const choice = /^[A-Z0-9/]+/i.exec(answer)?.[0] ?? "";
  return choice.toUpperCase() === expected.value.toUpperCase() ? "correct" : "wrong";
}

/** Whether two readings of a live source are the same answer. */
export function sameExpected(before: Expected, after: Expected): boolean {
  if (before.kind === "number" && after.kind === "number") return before.value === after.value;
  return JSON.stringify(before) === JSON.stringify(after);
}
