// The paid run. Every question, in every arm, against the Claude API. See bench/README.md.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

import { version as packageVersion } from "../package.json";
import { setLogLevel } from "../src/index";
import { runAgent, type AgentRun, type Effort, type MessagesClient } from "./agent";
import { CASES } from "./cases";
import { extractAnswer, gradeAnswer, sameExpected } from "./grade";
import { runOpenAiAgent, type ResponsesClient } from "./openai-agent";
import { costUsd, PRICED_MODELS } from "./pricing";
import { buildReport } from "./report";
import {
  ARMS,
  type Arm,
  type BenchCase,
  type Expected,
  type Outcome,
  type ResultRow,
  type Usage,
} from "./types";

const CASE_TIMEOUT_MS = 5 * 60_000;

export interface RunConfig {
  client: MessagesClient | ResponsesClient;
  model: string;
  effort: Effort;
  arms: readonly Arm[];
  cases: readonly BenchCase[];
  reps: number;
  concurrency: number;
  maxCostUsd: number;
  outDir: string;
}

interface Job {
  testCase: BenchCase;
  arm: Arm;
  rep: number;
}

const resolveExpected = async (testCase: BenchCase): Promise<Expected> =>
  typeof testCase.expected === "function" ? testCase.expected() : testCase.expected;

function outcomeOf(run: AgentRun, expected: Expected): Outcome {
  if (run.stop !== "done") return run.stop;
  return gradeAnswer(extractAnswer(run.text), expected);
}

async function runJob(
  job: Job,
  config: RunConfig,
  addCost: (usd: number) => void,
): Promise<{ row: ResultRow; run: AgentRun }> {
  const { testCase, arm, rep } = job;
  const expected = await resolveExpected(testCase);
  const { client } = config;
  const options = {
    model: config.model,
    effort: config.effort,
    arm,
    testCase,
    signal: AbortSignal.timeout(CASE_TIMEOUT_MS),
    onUsage: (usage: Usage) => {
      addCost(costUsd(config.model, usage));
    },
  };
  const run = await ("responses" in client
    ? runOpenAiAgent({ ...options, client })
    : runAgent({ ...options, client }));
  // A new METAR during the question makes the answer key ambiguous: drop the attempt, do not grade it.
  if (!sameExpected(expected, await resolveExpected(testCase)))
    throw new Error("The live source changed during the question");
  const row: ResultRow = {
    caseId: testCase.id,
    category: testCase.category,
    arm,
    rep,
    outcome: outcomeOf(run, expected),
    answer: extractAnswer(run.text),
    expected,
    servedModel: run.servedModel,
    toolCalls: run.toolCalls,
    turns: run.turns,
    usage: run.usage,
    costUsd: costUsd(config.model, run.usage),
    modelSeconds: run.modelSeconds,
  };
  return { row, run };
}

/** Runs every job and writes results.jsonl, errors.jsonl, transcripts/ and report.md to `outDir`. */
export async function runBenchmark(config: RunConfig): Promise<ResultRow[]> {
  const { outDir, maxCostUsd, model, effort, reps } = config;
  const startedAt = new Date().toISOString();
  mkdirSync(join(outDir, "transcripts"), { recursive: true });

  // Arms of one question stay together, so they see the same live data.
  const jobs: Job[] = [];
  for (let rep = 1; rep <= reps; rep += 1)
    for (const testCase of config.cases)
      for (const arm of config.arms) jobs.push({ testCase, arm, rep });

  const rows: ResultRow[] = [];
  let next = 0;
  let spent = 0;
  let errors = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length && spent < maxCostUsd) {
      const job = jobs[next] as Job;
      next += 1;
      const name = `${job.testCase.id}.${job.arm}.${String(job.rep)}`;
      try {
        const { row, run } = await runJob(job, config, (usd) => {
          spent += usd;
        });
        rows.push(row);
        appendFileSync(join(outDir, "results.jsonl"), `${JSON.stringify(row)}\n`);
        writeFileSync(
          join(outDir, "transcripts", `${name}.json`),
          JSON.stringify(run.transcript, null, 1),
        );
        console.log(
          `${row.outcome.padEnd(10)}${name}  ${row.answer ?? "-"}  ($${spent.toFixed(2)})`,
        );
      } catch (error) {
        if (
          error instanceof Anthropic.AuthenticationError ||
          error instanceof OpenAI.AuthenticationError
        )
          throw error;
        errors += 1;
        const message = error instanceof Error ? error.message : String(error);
        appendFileSync(
          join(outDir, "errors.jsonl"),
          `${JSON.stringify({ caseId: job.testCase.id, arm: job.arm, rep: job.rep, message })}\n`,
        );
        console.error(`error     ${name}  ${message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: config.concurrency }, worker));

  const report = buildReport(rows, {
    model,
    effort,
    packageVersion,
    startedAt,
    reps,
    errors,
    totalCostUsd: spent,
    stoppedAtCap: next < jobs.length,
  });
  writeFileSync(join(outDir, "report.md"), report);
  return rows;
}

function pickArms(list: string | undefined): readonly Arm[] {
  if (!list) return ARMS;
  return list.split(",").map((name) => {
    const arm = ARMS.find((a) => a === name);
    if (!arm) throw new Error(`Unknown arm ${name}. Known: ${ARMS.join(", ")}`);
    return arm;
  });
}

function positive(name: string, value: string): number {
  const parsed = Number(value);
  if (!(parsed > 0)) throw new Error(`--${name} must be a positive number`);
  return parsed;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      model: { type: "string", default: "claude-opus-5-6" },
      effort: { type: "string", default: "medium" },
      arms: { type: "string" },
      cases: { type: "string", default: "" },
      reps: { type: "string", default: "1" },
      concurrency: { type: "string", default: "3" },
      "max-cost": { type: "string" },
    },
  });
  if (!values["max-cost"])
    throw new Error(
      "This run is billed. Set a cap in USD, for example: npm run bench -- --max-cost 5",
    );
  if (!PRICED_MODELS.includes(values.model))
    throw new Error(`No price for ${values.model}. Known: ${PRICED_MODELS.join(", ")}`);
  const effort = (["low", "medium", "high"] as const).find((e) => e === values.effort);
  if (!effort) throw new Error("--effort must be low, medium or high");
  const cases = CASES.filter((c) => c.id.startsWith(values.cases));
  if (cases.length === 0) throw new Error(`No question id starts with ${values.cases}`);

  setLogLevel("error");
  const outDir = join(__dirname, "results", new Date().toISOString().replace(/[:.]/g, "-"));
  await runBenchmark({
    client: values.model.startsWith("claude-") ? new Anthropic() : new OpenAI(),
    model: values.model,
    effort,
    arms: pickArms(values.arms),
    cases,
    reps: Math.ceil(positive("reps", values.reps)),
    concurrency: Math.ceil(positive("concurrency", values.concurrency)),
    maxCostUsd: positive("max-cost", values["max-cost"]),
    outDir,
  });
  console.log(`\nReport: ${join(outDir, "report.md")}`);
}

if (require.main === module)
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
