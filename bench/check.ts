// The keyless check: does the answer key hold, and can the tools reach it?
// Run: npm run bench:check            (calls the live weather source)
//      npm run bench:check -- --offline

import { setLogLevel, handlers } from "../src/index";
import { CASES } from "./cases";
import { gradeAnswer } from "./grade";
import type { BenchCase, Expected, ToolCaller } from "./types";

export interface CheckResult {
  id: string;
  status: "agrees" | "disagrees" | "known_issue" | "no_tool_check";
  detail: string;
}

export const callTool: ToolCaller = async (tool, args) => {
  const handler = handlers[tool];
  if (!handler) throw new Error(`no tool ${tool}`);
  const result = await handler(args);
  if (!result.success) throw new Error(result.error ?? `${tool} failed`);
  return result.data as Record<string, unknown>;
};

async function answerWithTools({ solve, toolCheck }: BenchCase): Promise<string> {
  if (solve) return String(await solve(callTool));
  if (!toolCheck) throw new Error("The case has no tool check");
  return String(toolCheck.pick(await callTool(toolCheck.tool, toolCheck.args)));
}

/** Runs the case's reference tool calls and grades the result like a model's answer. */
export async function checkCase(testCase: BenchCase): Promise<CheckResult> {
  const { id, toolCheck, solve, knownIssue } = testCase;
  if (!toolCheck && !solve) return { id, status: "no_tool_check", detail: "" };
  const expected =
    typeof testCase.expected === "function" ? await testCase.expected() : testCase.expected;
  const failed = knownIssue ? "known_issue" : "disagrees";
  try {
    const answer = await answerWithTools(testCase);
    return {
      id,
      status: gradeAnswer(answer, expected) === "correct" ? "agrees" : failed,
      detail: `tool ${answer}, answer key ${describeExpected(expected)}`,
    };
  } catch (error) {
    return { id, status: failed, detail: error instanceof Error ? error.message : String(error) };
  }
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
