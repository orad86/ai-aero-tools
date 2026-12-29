// The paid briefing run: every flight, in every arm. See bench/README.md.

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { version as packageVersion } from "../../package.json";
import { setLogLevel } from "../../src/index";
import type { AgentRun } from "../agent";
import { costUsd } from "../pricing";
import { ask, readRunOptions, runPool, type RunConfig } from "../run";
import type { Arm } from "../types";
import { readBriefingKey } from "./answer-key";
import { briefingPrompt, FLIGHTS, takeoffAfter, type Flight } from "./flights";
import { extractBriefing, gradeBriefing } from "./grade";
import { buildBriefingReport, type BriefingRow } from "./report";

const BRIEFING_TIMEOUT_MS = 10 * 60_000;
/** The code sandbox alone cannot look anything up, so it is left out unless asked for. */
const DEFAULT_ARMS: readonly Arm[] = ["none", "web", "aero"];

type BriefingConfig = Omit<RunConfig, "cases"> & { flights: readonly Flight[] };
interface Job {
  flight: Flight;
  arm: Arm;
  rep: number;
}

async function runBriefing(
  { flight, arm, rep }: Job,
  { client, model, effort }: BriefingConfig,
  addCost: (usd: number) => void,
): Promise<{ row: BriefingRow; run: AgentRun }> {
  const now = new Date();
  const takeoff = takeoffAfter(now);
  const before = await readBriefingKey(flight, takeoff);
  const startedAt = Date.now();
  const run = await ask(client, {
    model,
    effort,
    arm,
    prompt: briefingPrompt(flight, takeoff, now),
    signal: AbortSignal.timeout(BRIEFING_TIMEOUT_MS),
    onUsage: (usage) => {
      addCost(costUsd(model, usage));
    },
  });
  const wallSeconds = (Date.now() - startedAt) / 1000;
  const after = await readBriefingKey(flight, takeoff);
  const answers = run.stop === "done" ? extractBriefing(run.text) : null;
  const row: BriefingRow = {
    flightId: flight.id,
    arm,
    rep,
    takeoffUtc: takeoff.toISOString(),
    outcomes: await gradeBriefing(answers, before, after),
    answers,
    keys: [before, after],
    servedModel: run.servedModel,
    toolCalls: run.toolCalls,
    turns: run.turns,
    usage: run.usage,
    costUsd: costUsd(model, run.usage),
    modelSeconds: run.modelSeconds,
    wallSeconds,
  };
  return { row, run };
}

/** Runs every briefing and writes results.jsonl, errors.jsonl, transcripts/ and report.md. */
export async function runBriefings(config: BriefingConfig): Promise<BriefingRow[]> {
  const { model, effort, reps, outDir } = config;
  const startedAt = new Date().toISOString();
  const jobs: Job[] = [];
  for (let rep = 1; rep <= reps; rep += 1)
    for (const flight of config.flights)
      for (const arm of config.arms) jobs.push({ flight, arm, rep });

  const { rows, ...totals } = await runPool<Job, BriefingRow>(jobs, config, {
    nameOf: ({ flight, arm, rep }) => `${flight.id}.${arm}.${String(rep)}`,
    summarize: ({ outcomes }) => {
      const all = Object.values(outcomes);
      return `${String(all.filter((o) => o === "correct").length)}/${String(all.length)} items right`;
    },
    run: (job, addCost) => runBriefing(job, config, addCost),
  });
  const info = { model, effort, packageVersion, startedAt, reps, ...totals };
  writeFileSync(join(outDir, "report.md"), buildBriefingReport(rows, info));
  return rows;
}

async function main(): Promise<void> {
  const { idPrefix, ...options } = readRunOptions(DEFAULT_ARMS);
  const flights = FLIGHTS.filter((flight) => flight.id.startsWith(idPrefix));
  if (flights.length === 0) throw new Error(`No flight id starts with ${idPrefix}`);
  setLogLevel("error");
  await runBriefings({ ...options, flights });
  console.log(`\nReport: ${join(options.outDir, "report.md")}`);
}

if (require.main === module)
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
