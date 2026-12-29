import { ARM_NAMES, mean, table, wilson, type ReportInfo } from "../report";
import { ARMS, type Arm, type Outcome, type Usage } from "../types";
import type { BriefingKey } from "./answer-key";
import { ITEMS, type Item } from "./flights";

export interface BriefingRow {
  flightId: string;
  arm: Arm;
  rep: number;
  takeoffUtc: string;
  outcomes: Partial<Record<Item, Outcome>>;
  answers: Record<string, unknown> | null;
  /** The key read before and after the briefing. */
  keys: [BriefingKey, BriefingKey];
  servedModel: string;
  toolCalls: string[];
  turns: number;
  usage: Usage;
  costUsd: number;
  modelSeconds: number;
  /** From the question to the briefing, the time our own tools take included. */
  wallSeconds: number;
}

const outcomesOf = (rows: BriefingRow[]): Outcome[] =>
  rows.flatMap((r) => Object.values(r.outcomes));
const isRight = (row: BriefingRow): boolean =>
  Object.values(row.outcomes).every((outcome) => outcome === "correct");
const isSafe = (row: BriefingRow): boolean => !Object.values(row.outcomes).includes("wrong");
const ratio = (part: number, all: number): string =>
  all === 0 ? "-" : `${String(part)}/${String(all)} (${((100 * part) / all).toFixed(0)} %)`;

function summaryRow(arm: Arm, rows: BriefingRow[]): string[] {
  const outcomes = outcomesOf(rows);
  const count = (outcome: Outcome) => outcomes.filter((o) => o === outcome).length;
  const complete = rows.filter(isRight).length;
  const [low, high] = wilson(complete, rows.length);
  const [correct, wrong, declined] = [count("correct"), count("wrong"), count("declined")];
  return [
    ARM_NAMES[arm],
    ratio(complete, rows.length),
    `${low.toFixed(0)}-${high.toFixed(0)} %`,
    ratio(correct, outcomes.length),
    String(wrong),
    String(declined),
    String(outcomes.length - correct - wrong - declined),
    ratio(rows.filter(isSafe).length, rows.length),
    `$${mean(rows.map((r) => r.costUsd)).toFixed(3)}`,
    `${mean(rows.map((r) => r.wallSeconds)).toFixed(0)} s`,
  ];
}

export function buildBriefingReport(rows: BriefingRow[], info: ReportInfo): string {
  const byArm = ARMS.map((arm) => ({ arm, rows: rows.filter((r) => r.arm === arm) })).filter(
    (group) => group.rows.length > 0,
  );
  const itemScore = (group: BriefingRow[], item: Item) => {
    const outcomes = group.flatMap((r) => r.outcomes[item] ?? []);
    return ratio(outcomes.filter((o) => o === "correct").length, outcomes.length);
  };
  const missed = rows
    .filter((r) => r.arm === "aero")
    .flatMap((r) =>
      (Object.entries(r.outcomes) as [Item, Outcome][])
        .filter(([, outcome]) => outcome !== "correct")
        .map(([item, outcome]) => [
          r.flightId,
          item,
          outcome,
          JSON.stringify(r.answers?.[item] ?? null).replace(/[\\|]/g, "\\$&"),
          JSON.stringify(r.keys[0][item]).replace(/[\\|]/g, "\\$&"),
        ]),
    );
  return [
    "# Flight briefing results",
    "",
    `Model \`${info.model}\`, effort ${info.effort}, ai-aero-tools ${info.packageVersion}, ${info.startedAt}. ` +
      `${String(info.reps)} run(s) of each flight in each arm; $${info.totalCostUsd.toFixed(2)} in total; ` +
      `${String(info.errors)} attempt(s) lost to errors and not scored.`,
    ...(info.stoppedAtCap
      ? ["", "**Incomplete: the run stopped at its cost cap. Do not quote these scores.**"]
      : []),
    "",
    table(
      [
        "Arm",
        "Whole briefing right",
        "95 % interval",
        "Items right",
        "Items wrong",
        "Items unknown",
        "Items missing",
        "Briefings with nothing wrong",
        "Cost / briefing",
        "Time / briefing",
      ],
      byArm.map((group) => summaryRow(group.arm, group.rows)),
    ),
    "",
    "## By item",
    "",
    table(
      ["Item", ...byArm.map(({ arm }) => ARM_NAMES[arm])],
      ITEMS.map((item) => [item, ...byArm.map((group) => itemScore(group.rows, item))]),
    ),
    "",
    "## What ai-aero-tools missed",
    "",
    missed.length === 0
      ? "Nothing in this run."
      : table(["Flight", "Item", "Outcome", "Answer", "Key"], missed),
    "",
  ].join("\n");
}
