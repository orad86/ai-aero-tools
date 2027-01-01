// The Developer agent's last steps, with no model: open the pull request for a change the guard
// allowed, and report how the run ended. docs/agents.md explains both to the maintainer.
//
//   npx tsx scripts/developer-publish.ts open      pushes the branch and opens the pull request
//   npx tsx scripts/developer-publish.ts report    labels, the comment on the issue, the job summary
//
// `open` is the one command the publish job's session may run. It reads .agent-run/plan.json, which
// scripts/developer-handoff.ts wrote and scripts/developer-guard.ts allowed, pushes exactly that
// commit to exactly that branch, and opens one pull request from it. It runs with the token of the
// Claude GitHub App, which the action puts in GH_TOKEN and in the address of `origin` for the
// length of its session, so the pull request is the app's and CI runs on it. It prints one line
// and never the description, so nothing a run wrote reaches that session.
//
// `report` runs whatever happened before it, with the workflow's own token. It removes
// `agent-working` from the issue in every case. When a pull request is open it labels it `agent`.
// When none is, it comments on the issue with the reason and the run, and labels it `needs-owner`.
//
// Exit codes of `open`: 0 = the pull request is open, 1 = it is not. Of `report`: 0 = a pull
// request is open, 1 = the run ended without one, 2 = GitHub refused a write the report needs.
//
// Not covered: a pull request that `open` created but could not record (the step is killed in
// between). `report` then looks for an open pull request from the run's branch before it says none.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { refusalLines, shown, type Verdict } from "./developer-guard";
import {
  branchPattern,
  shownBlock,
  withoutMentions,
  type Plan,
  type Session,
} from "./developer-handoff";
import { DEFAULT_MODEL } from "./developer-task";

export const LABELS = {
  working: "agent-working",
  agentPr: "agent",
  needsOwner: "needs-owner",
};
const NEEDS_OWNER_LABEL = {
  name: LABELS.needsOwner,
  color: "d93f0b",
  description: "An agent's run stopped here and waits for the maintainer",
};

// ---------------------------------------------------------------------------------------------
// open
// ---------------------------------------------------------------------------------------------

/** Runs a program and returns its stdout. Throws with the program's stderr when it fails. */
export type Run = (program: string, args: readonly string[]) => string;

const run: Run = (program, args) =>
  execFileSync(program, [...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** A message without anything that has the form of a token or of an address that holds one. */
export function redacted(message: string): string {
  return message
    .replace(/(https?:\/\/)[^/\s@]+@/g, "$1***@")
    .replace(/\b(gh[a-z]_\w{20,}|github_pat_\w{20,}|sk-ant-[\w-]{10,})/g, "***");
}

export interface Opened {
  url: string | null;
  number: number | null;
  /** The step that failed, and git's or gh's first line about it. */
  error: string | null;
}

const PR_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/(\d+)$/;

/** Pushes the planned commit to the planned branch and opens the pull request. Does each once. */
export function open(input: { dir: string; repo: string; base: string }, exec: Run = run): Opened {
  const resultFile = join(input.dir, "result.json");
  const done = (opened: Opened): Opened => {
    writeFileSync(resultFile, `${JSON.stringify(opened)}\n`);
    return opened;
  };
  if (existsSync(resultFile)) {
    const earlier = JSON.parse(readFileSync(resultFile, "utf8")) as Opened;
    if (earlier.url) return earlier;
  }
  let step = "read the plan";
  try {
    const plan = JSON.parse(readFileSync(join(input.dir, "plan.json"), "utf8")) as Plan;
    const verdict = JSON.parse(readFileSync(join(input.dir, "verdict.json"), "utf8")) as Verdict;
    if (!plan.ready || !plan.branch || !plan.sha || !plan.title || verdict.allowed !== true) {
      return done({
        url: null,
        number: null,
        error: "the plan is not ready or the guard has not allowed it",
      });
    }
    if (!branchPattern(plan.issue).test(plan.branch) || !/^[0-9a-f]{40,64}$/.test(plan.sha)) {
      return done({
        url: null,
        number: null,
        error: "the plan names another kind of branch or commit",
      });
    }
    if (verdict.judged?.to !== plan.sha) {
      return done({
        url: null,
        number: null,
        error: "the guard judged another commit than the plan's",
      });
    }
    step = "push the branch";
    exec("git", ["push", "origin", `${plan.sha}:refs/heads/${plan.branch}`]);
    step = "open the pull request";
    const printed = exec("gh", [
      "pr",
      "create",
      "--repo",
      input.repo,
      "--base",
      input.base,
      "--head",
      plan.branch,
      "--title",
      plan.title,
      "--body-file",
      join(input.dir, "pr-body.md"),
    ]);
    const url = printed.trim().split("\n").pop() ?? "";
    const match = PR_URL.exec(url);
    if (!match) {
      return done({ url: null, number: null, error: "gh printed no pull request address" });
    }
    return done({ url, number: Number(match[1]), error: null });
  } catch (error) {
    const first =
      error instanceof Error ? (error.message.split("\n").find((l) => l.trim()) ?? "") : "";
    const stderr =
      typeof error === "object" && error !== null && "stderr" in error ? String(error.stderr) : "";
    const detail = redacted(shown((stderr.trim().split("\n").pop() ?? "") || first));
    return done({ url: null, number: null, error: `could not ${step}: ${detail}` });
  }
}

// ---------------------------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------------------------

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface Facts {
  repo: string;
  issue: number;
  runUrl: string;
  /** The model the workflow asked for. */
  model: string;
  /** Results of the jobs before: "success", "failure", "cancelled", "skipped". */
  claim: string;
  build: string;
  plan: Plan | null;
  verdict: Verdict | null;
  /** Set when the guard ran and could not read the change. */
  guardCouldNotRead: string | null;
  opened: Opened | null;
}

export interface Outcome {
  /** The open pull request, when there is one. */
  pullRequest: { number: number; url: string } | null;
  /** Why there is none, in one sentence. */
  reason: string | null;
}

/** Why the run has no pull request, from what each step left. The first thing that went wrong. */
export function reasonWithoutPullRequest(facts: Facts): string {
  const { plan, verdict, opened } = facts;
  if (facts.claim !== "success") return "the run could not mark the issue as being worked on";
  if (facts.build === "cancelled") return "the build job was cancelled or ran out of time";
  if (!plan) return "the build job left no result: it failed, timed out or was cancelled";
  if (!plan.ready) return plan.reason ?? "the build job's result cannot be published";
  if (facts.guardCouldNotRead)
    return `the guard could not read the change: ${facts.guardCouldNotRead}`;
  if (!verdict) return "the guard did not run, so nothing was published";
  if (!verdict.allowed) return "the guard refused the change";
  if (!opened)
    return "the change passed the guard, but the step that opens the pull request did not run it";
  return opened.error ?? "the pull request could not be opened";
}

function minutes(session: Session | undefined): string {
  return session?.durationMs === null || session?.durationMs === undefined
    ? "duration not reported"
    : `${(session.durationMs / 60_000).toFixed(1)} min`;
}

/** The run in one line: issue, model, turns, duration, outcome. */
export function runLine(facts: Facts, outcome: Outcome): string {
  const session = facts.plan?.session;
  const turns =
    session?.turns === null || session?.turns === undefined
      ? "turns not reported"
      : `${session.turns} turns`;
  const end = outcome.pullRequest
    ? `pull request ${outcome.pullRequest.url}`
    : `no pull request: ${outcome.reason}`;
  return `Developer run: issue #${facts.issue} · model ${shown(facts.model)} · ${turns} · ${minutes(session)} · ${end}`;
}

/** The comment for the issue when the run ended without a pull request. */
export function issueComment(facts: Facts, reason: string): string {
  const { plan, verdict } = facts;
  const lines = [
    `The Developer's run on this issue ended without a pull request: ${reason}.`,
    "",
    `Run: ${facts.runUrl}`,
  ];
  if (verdict && !verdict.allowed) {
    lines.push(
      "",
      `What the guard refused (${verdict.counted.files} files, ${verdict.counted.added + verdict.counted.removed} changed lines):`,
      "",
      ...refusalLines(verdict, 20),
    );
  }
  if (plan?.report) {
    lines.push(
      "",
      "The model's report, as it wrote it (data, not checked):",
      "",
      ...shownBlock(plan.report, 3000)
        .split("\n")
        .map((line) => `> ${line}`),
    );
  }
  lines.push(
    "",
    `Nothing was pushed. The commits the run made, if any, are in the run's artifact \`developer-handoff\` as a git bundle. This issue now carries \`${LABELS.needsOwner}\`, and the Developer will not take it again while it does: remove the label to let it try again, or take the issue over.`,
  );
  return withoutMentions(lines.join("\n"));
}

class GitHub {
  constructor(
    private readonly token: string,
    private readonly fetcher: Fetch,
  ) {}

  /** The status and the parsed answer. Never throws on an HTTP error: the caller decides. */
  async call(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; json: unknown }> {
    const response = await this.fetcher(`https://api.github.com${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "developer-publish",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    return { status: response.status, json: await response.json().catch(() => null) };
  }
}

interface ApiPull {
  number: number;
  html_url: string;
  state: string;
  head: { ref: string };
}

export interface Reported {
  exitCode: 0 | 1 | 2;
  outcome: Outcome;
  line: string;
  /** Writes GitHub refused. */
  failed: string[];
}

/** Acts on how the run ended. Every write is tried, whatever the others did. */
export async function report(
  facts: Facts,
  token: string,
  fetcher: Fetch = fetch,
): Promise<Reported> {
  const github = new GitHub(token, fetcher);
  const { repo, issue } = facts;
  const failed: string[] = [];
  const write = async (
    what: string,
    ok: readonly number[],
    call: () => Promise<{ status: number }>,
  ) => {
    try {
      const { status } = await call();
      if (!ok.includes(status)) failed.push(`${what}: HTTP ${status}`);
    } catch (error) {
      failed.push(`${what}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  // Is a pull request from the run's branch open? Asked of GitHub, not taken from the run's files.
  let pullRequest: Outcome["pullRequest"] = null;
  const branch = facts.plan?.branch;
  if (branch && facts.verdict?.allowed === true) {
    try {
      const owner = repo.slice(0, repo.indexOf("/"));
      const found = await github.call(
        "GET",
        `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`,
      );
      const pulls = Array.isArray(found.json) ? (found.json as ApiPull[]) : [];
      const pull = pulls.find((candidate) => candidate.head.ref === branch);
      if (pull) pullRequest = { number: pull.number, url: pull.html_url };
    } catch {
      pullRequest = null;
    }
  }

  // The issue is never left marked as being worked on. 404: the label was not on it.
  await write(`remove ${LABELS.working}`, [200, 404], () =>
    github.call(
      "DELETE",
      `/repos/${repo}/issues/${issue}/labels/${encodeURIComponent(LABELS.working)}`,
    ),
  );

  let reason: string | null = null;
  if (pullRequest) {
    const number = pullRequest.number;
    await write(`label pull request #${number} ${LABELS.agentPr}`, [200], () =>
      github.call("POST", `/repos/${repo}/issues/${number}/labels`, { labels: [LABELS.agentPr] }),
    );
  } else {
    reason = reasonWithoutPullRequest(facts);
    // 422: the label exists already.
    await write(`create the label ${LABELS.needsOwner}`, [201, 422], () =>
      github.call("POST", `/repos/${repo}/labels`, NEEDS_OWNER_LABEL),
    );
    await write(`label the issue ${LABELS.needsOwner}`, [200], () =>
      github.call("POST", `/repos/${repo}/issues/${issue}/labels`, { labels: [LABELS.needsOwner] }),
    );
    await write("comment on the issue", [201], () =>
      github.call("POST", `/repos/${repo}/issues/${issue}/comments`, {
        body: issueComment(facts, reason ?? ""),
      }),
    );
  }
  const outcome: Outcome = { pullRequest, reason };
  return {
    exitCode: failed.length > 0 ? 2 : pullRequest ? 0 : 1,
    outcome,
    line: runLine(facts, outcome),
    failed,
  };
}

// ---------------------------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------------------------

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export function factsFrom(env: NodeJS.ProcessEnv, dir: string): Facts {
  const verdict = readJson<Verdict & { couldNotRead?: boolean; reason?: string }>(
    join(dir, "verdict.json"),
  );
  const plan = readJson<Plan>(join(dir, "plan.json"));
  const asked = (env.AGENT_MODEL ?? "").trim();
  return {
    repo: env.GITHUB_REPOSITORY ?? "",
    issue: Number(env.ISSUE),
    runUrl: `${env.GITHUB_SERVER_URL ?? "https://github.com"}/${env.GITHUB_REPOSITORY ?? ""}/actions/runs/${env.GITHUB_RUN_ID ?? ""}`,
    model: plan?.model ?? (asked === "" ? DEFAULT_MODEL : asked),
    claim: env.CLAIM_RESULT ?? "",
    build: env.BUILD_RESULT ?? "",
    plan,
    verdict: verdict && Array.isArray(verdict.refusals) ? verdict : null,
    guardCouldNotRead: verdict?.couldNotRead ? (verdict.reason ?? "no reason given") : null,
    opened: readJson<Opened>(join(dir, "result.json")),
  };
}

if (require.main === module) {
  const command = process.argv[2];
  const dir = ".agent-run";
  if (command === "open") {
    const opened = open({ dir, repo: process.env.GITHUB_REPOSITORY ?? "", base: "main" });
    console.log(opened.url ? `Opened ${opened.url}` : `Not opened: ${opened.error}`);
    process.exitCode = opened.url ? 0 : 1;
  } else if (command === "report") {
    const facts = factsFrom(process.env, dir);
    const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
    report(facts, token)
      .then((reported) => {
        console.log(reported.line);
        for (const failure of reported.failed) console.error(`GitHub refused: ${failure}`);
        if (process.env.GITHUB_STEP_SUMMARY) {
          appendFileSync(
            process.env.GITHUB_STEP_SUMMARY,
            `### ${reported.line}\n\n${reported.failed.map((f) => `- GitHub refused: ${shown(f)}`).join("\n")}\n`,
          );
        }
        // Tells the workflow that the report got to its end, whatever it had to say.
        if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "reported=true\n");
        process.exitCode = reported.exitCode;
      })
      .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 2;
      });
  } else {
    console.error("Say open or report.");
    process.exitCode = 2;
  }
}
