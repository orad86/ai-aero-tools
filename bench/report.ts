import { ARMS, type Arm, type Category, type Outcome, type ResultRow } from "./types";

export const ARM_NAMES: Record<Arm, string> = {
  none: "No tools",
  code: "Code execution",
  web: "Web search and code",
  aero: "ai-aero-tools",
};
const CATEGORIES: Category[] = [
  "calculation",
  "planning",
  "rules",
  "airport",
  "navigation",
  "chained",
  "live",
  "unanswerable",
];

/** 95 % Wilson interval of a proportion, in percent. */
export function wilson(successes: number, total: number): [number, number] {
  if (total === 0) return [0, 100];
  const z = 1.96;
  const p = successes / total;
  const centre = p + z ** 2 / (2 * total);
  const spread = z * Math.sqrt((p * (1 - p)) / total + z ** 2 / (4 * total ** 2));
  const scale = 100 / (1 + z ** 2 / total);
  return [Math.max(0, (centre - spread) * scale), Math.min(100, (centre + spread) * scale)];
}

const count = (rows: ResultRow[], outcome: Outcome): number =>
  rows.filter((r) => r.outcome === outcome).length;
export const mean = (values: number[]): number =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
export const table = (header: string[], body: string[][]): string =>
  [header, header.map(() => "---"), ...body].map((cells) => `| ${cells.join(" | ")} |`).join("\n");

function score(rows: ResultRow[]): string {
  if (rows.length === 0) return "-";
  const correct = count(rows, "correct");
  return `${String(correct)}/${String(rows.length)} (${((100 * correct) / rows.length).toFixed(0)} %)`;
}

function summaryRow(arm: Arm, rows: ResultRow[]): string[] {
  const [low, high] = wilson(count(rows, "correct"), rows.length);
  const other = count(rows, "no_answer") + count(rows, "truncated") + count(rows, "refused");
  return [
    ARM_NAMES[arm],
    score(rows),
    `${low.toFixed(0)}-${high.toFixed(0)} %`,
    String(count(rows, "wrong")),
    String(count(rows, "declined")),
    String(other),
    `$${mean(rows.map((r) => r.costUsd)).toFixed(4)}`,
    `${mean(rows.map((r) => r.modelSeconds)).toFixed(1)} s`,
  ];
}

export interface ReportInfo {
  model: string;
  effort: string;
  packageVersion: string;
  startedAt: string;
  reps: number;
  errors: number;
  totalCostUsd: number;
  stoppedAtCap: boolean;
}

export function buildReport(rows: ResultRow[], info: ReportInfo): string {
  const byArm = ARMS.map((arm) => ({ arm, rows: rows.filter((r) => r.arm === arm) })).filter(
    (group) => group.rows.length > 0,
  );
  const names = byArm.map(({ arm }) => ARM_NAMES[arm]);
  const missed = rows.filter((r) => r.arm === "aero" && r.outcome !== "correct");
  return [
    "# Benchmark results",
    "",
    `Model \`${info.model}\`, effort ${info.effort}, ai-aero-tools ${info.packageVersion}, ${info.startedAt}. ` +
      `${String(info.reps)} run(s) of each question in each arm; $${info.totalCostUsd.toFixed(2)} in total; ` +
      `${String(info.errors)} attempt(s) lost to infrastructure errors and not scored.`,
    ...(info.stoppedAtCap
      ? ["", "**Incomplete: the run stopped at its cost cap. Do not quote these scores.**"]
      : []),
    "",
    table(
      [
        "Arm",
        "Correct",
        "95 % interval",
        "Wrong",
        "Said unknown",
        "No usable answer",
        "Cost / question",
        "Model time",
      ],
      byArm.map((group) => summaryRow(group.arm, group.rows)),
    ),
    "",
    '"Wrong" is a confident wrong answer. "Said unknown" is an honest miss. The interval treats every answer as independent, so with several runs per question it is narrower than it should be.',
    "",
    "## By category",
    "",
    table(
      ["Category", ...names],
      CATEGORIES.map((category) => [
        category,
        ...byArm.map((group) => score(group.rows.filter((r) => r.category === category))),
      ]),
    ),
    "",
    "Without data access (no tools, code execution), the `live` questions cannot be answered; there the thing to compare is wrong against unknown.",
    "",
    "## What ai-aero-tools got wrong",
    "",
    missed.length === 0
      ? "Nothing in this run."
      : table(
          ["Question", "Outcome", "Answer", "Tools called"],
          missed.map((r) => [
            r.caseId,
            r.outcome,
            (r.answer ?? "-").replace(/[\\|]/g, "\\$&").slice(0, 80),
            r.toolCalls.join(", ") || "none",
          ]),
        ),
    "",
  ].join("\n");
}
