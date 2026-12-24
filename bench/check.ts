// The keyless check: does the answer key hold, and can the tools reach it?
// Run: npm run bench:check            (calls the live weather source)
//      npm run bench:check -- --offline

import { setLogLevel, handlers } from "../src/index";
import { CASES } from "./cases";
import { gradeAnswer } from "./grade";
import type { BenchCase, Expected } from "./types";

export interface CheckResult {
  id: string;
  status: "agrees" | "disagrees" | "known_issue" | "no_tool_check";
  detail: string;
}

/** Runs the case's reference tool call and grades it like a model's answer. */
export async function checkCase(testCase: BenchCase): Promise<CheckResult> {
  const { id, toolCheck } = testCase;
  if (!toolCheck) return { id, status: "no_tool_check", detail: "" };
  const expected =
    typeof testCase.expected === "function" ? await testCase.expected() : testCase.expected;
  const handler = handlers[toolCheck.tool];
  if (!handler) return { id, status: "disagrees", detail: `no tool ${toolCheck.tool}` };
  const result = await handler(toolCheck.args);
  if (!result.success) return { id, status: "disagrees", detail: result.error ?? "tool failed" };
  const answer = String(toolCheck.pick(result.data as Record<string, unknown>));
  const agrees = gradeAnswer(answer, expected) === "correct";
  return {
    id,
    status: agrees ? "agrees" : testCase.knownIssue ? "known_issue" : "disagrees",
    detail: `tool ${answer}, answer key ${describeExpected(expected)}`,
  };
}

export function describeExpected(expected: Expected): string {
  if (expected.kind === "unknown") return "UNKNOWN";
  if (expected.kind === "choice") return expected.value;
  return `${String(Number(expected.value.toFixed(3)))} ± ${String(expected.tolerance)}`;
}

async function main(): Promise<void> {
  setLogLevel("error");
  const offline = process.argv.includes("--offline");
  const cases = CASES.filter((c) => !offline || typeof c.expected !== "function");
  const results = await Promise.all(
    cases.map((c) =>
      checkCase(c).catch((error: unknown): CheckResult => ({
        id: c.id,
        status: "disagrees",
        detail: String(error),
      })),
    ),
  );
  for (const { id, status, detail } of results) console.log(`${status.padEnd(14)}${id}  ${detail}`);
  if (results.some((r) => r.status === "disagrees")) process.exitCode = 1;
}

if (require.main === module) void main();
