export type Arm = "none" | "code" | "web" | "aero";
export const ARMS: readonly Arm[] = ["none", "code", "web", "aero"];

/** The right answer. `unknown` marks a question nobody can answer: saying so is the correct reply. */
export type Expected =
  | { kind: "number"; value: number; tolerance: number; isBearing?: boolean }
  | { kind: "choice"; value: string }
  | { kind: "unknown" };

export type Category =
  | "calculation"
  | "planning"
  | "rules"
  | "airport"
  | "live"
  | "navigation"
  | "chained"
  | "unanswerable";

/** Latitude and longitude, decimal degrees. */
export type Position = [number, number];

/** Runs a tool and returns its data; throws when the tool fails. */
export type ToolCaller = (
  tool: string,
  args: Record<string, unknown>,
) => Promise<Record<string, unknown>>;

export interface BenchCase {
  id: string;
  category: Category;
  question: string;
  /** What the ANSWER line must hold, e.g. "a number in knots" or "YES or NO". */
  answerFormat: string;
  /** Where the expected answer comes from. Never this package. */
  source: string;
  /** A fixed answer, or a function that reads the live source just before and after the question. */
  expected: Expected | (() => Promise<Expected>);
  /** Call that shows the tools can reach the answer; the keyless check compares it with `expected`. */
  toolCheck?: {
    tool: string;
    args: Record<string, unknown>;
    pick: (data: Record<string, unknown>) => string | number;
  };
  /** Like `toolCheck`, for an answer that takes several calls. */
  solve?: (call: ToolCaller) => Promise<string | number>;
  /** Issue number of a known tool error behind a mismatch. The question stays in and still counts. */
  knownIssue?: number;
}

/** no_answer: the reply had no ANSWER line. Kept apart from `declined`, which is a stated UNKNOWN. */
export type Outcome = "correct" | "wrong" | "declined" | "no_answer" | "truncated" | "refused";

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Code containers started, where the provider bills them per session. */
  containers: number;
  /** Web searches, billed per search. Opening a page is not. */
  searches: number;
}

export interface ResultRow {
  caseId: string;
  category: Category;
  arm: Arm;
  rep: number;
  outcome: Outcome;
  answer: string | null;
  expected: Expected;
  servedModel: string;
  toolCalls: string[];
  turns: number;
  usage: Usage;
  costUsd: number;
  modelSeconds: number;
}
