// The Developer agent's handoff: carries what a run built from the job that ran the model to the
// job that may publish it, as files, with no model. docs/agents.md explains it to the maintainer.
//
//   build job, after the model:   npx tsx developer-handoff.ts pack --dir <dir> --base <sha> --branch <name> --issue <n> --model <id>
//   publish job, before the guard: npx tsx scripts/developer-handoff.ts unpack --dir <dir> --base <sha> --issue <n> --out .agent-run
//
// The build job holds no permission to write, so the branch leaves it as a git bundle next to one
// JSON file. The publish job trusts neither: everything the model or the code it ran could have
// written is checked here (`unpack`) and by scripts/developer-guard.ts before a token that can
// write exists. `unpack` fetches the bundle's commits into refs/agent-run/head and never checks
// them out.
//
// Exit codes of `unpack`: 0 = a change is ready for the guard, 1 = there is nothing to publish (the
// reason is in the plan), 2 = it could not read something. `pack` exits 0 unless it cannot write.
//
// Not covered: what the figures of the session (turns, duration, model) are worth. They come from
// the build job and are shown as that job reported them.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { CLOSING, gitIn, ReadError, shown, type Git } from "./developer-guard";

export const SCHEMA = 1;
const MAX_HANDOFF_BYTES = 1_000_000;
const MAX_BUNDLE_BYTES = 50_000_000;
const MAX_TITLE = 150;
const MAX_BODY = 60_000;
const MAX_REPORT = 4_000;

/** What the session's log says about itself: the model, the turns and the time it took. */
export interface Session {
  /** The result's subtype: "success", "error_max_turns"... Null when the log has no result. */
  subtype: string | null;
  isError: boolean | null;
  turns: number | null;
  durationMs: number | null;
  model: string | null;
}

/** The model's final answer (the run's --json-schema). */
export interface Answer {
  status: "ready" | "stopped";
  title: string;
  body: string;
  report: string;
}

export interface Handoff {
  schema: number;
  issue: number;
  branch: string;
  /** The model the workflow asked for. */
  model: string;
  /** The commit of main the run started from. */
  base: string;
  head: string | null;
  commits: number;
  session: Session;
  answer: Answer | null;
  /** Why there is no answer, when the build job knows. */
  stopped: string | null;
}

// ---------------------------------------------------------------------------------------------
// Pure parts
// ---------------------------------------------------------------------------------------------

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;

/**
 * Reads the action's execution file: the session's messages as a JSON list (the action's
 * base-action/src/run-claude-sdk.ts writes them). The first "system/init" message names the model,
 * the "result" message the turns and the duration.
 */
export function sessionFrom(executionJson: string | null): Session {
  const none: Session = {
    subtype: null,
    isError: null,
    turns: null,
    durationMs: null,
    model: null,
  };
  if (executionJson === null) return none;
  let messages: unknown;
  try {
    messages = JSON.parse(executionJson);
  } catch {
    return none;
  }
  if (!Array.isArray(messages)) return none;
  const objects = messages.filter(
    (message): message is Record<string, unknown> =>
      typeof message === "object" && message !== null,
  );
  const init = objects.find((m) => m.type === "system" && m.subtype === "init");
  const result = [...objects].reverse().find((m) => m.type === "result");
  return {
    subtype: text(result?.subtype),
    isError: typeof result?.is_error === "boolean" ? result.is_error : null,
    turns: count(result?.num_turns),
    durationMs: count(result?.duration_ms),
    model: text(init?.model),
  };
}

/** The model's answer from the action's `structured_output`, or null when it is not one. */
export function answerFrom(structuredOutput: string | undefined): Answer | null {
  if (!structuredOutput) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(structuredOutput);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const fields = parsed as Record<string, unknown>;
  if (fields.status !== "ready" && fields.status !== "stopped") return null;
  return {
    status: fields.status,
    title: text(fields.title) ?? "",
    body: text(fields.body) ?? "",
    report: text(fields.report) ?? "",
  };
}

export function branchPattern(issue: number): RegExp {
  return new RegExp(`^agent/issue-${issue}-[a-z0-9]+(-[a-z0-9]+)*$`);
}

/** The account a Markdown "@name" would notify is not notified: a zero-width space follows the "@". */
export function withoutMentions(markdown: string): string {
  return markdown.replace(/(^|[^\w`])@(?=[A-Za-z0-9])/g, "$1@\u200b");
}

/** A closing keyword that points at another issue is made plain words: it would close that issue on merge. */
export function withoutOtherClosings(markdown: string, issue: number, repo: string): string {
  return markdown.replace(CLOSING, (match: string, keyword: string, gap: string, ...rest) => {
    const groups = rest as (string | undefined)[];
    const [prefix, hash, urlRepo, urlNumber, ghNumber] = groups;
    const number = Number(hash ?? urlNumber ?? ghNumber);
    const target = (prefix ?? urlRepo ?? repo).toLowerCase();
    if (number === issue && target === repo.toLowerCase()) return match;
    const words = `issue ${number}${target === repo.toLowerCase() ? "" : ` of ${target}`}`;
    return `${keyword}${/\s$/.test(gap) ? gap : `${gap} `}${words}`;
  });
}
export const AGENT_SENTENCE =
  "Written by an AI agent (Claude) in an unattended run; the maintainer reviews it before merge.";

/** The pull request's description as it is opened: the model's text, made safe and completed. */
export function finalBody(input: {
  body: string;
  issue: number;
  repo: string;
  model: string;
  runUrl: string;
}): string {
  const { issue, repo, model, runUrl } = input;
  let body = withoutMentions(withoutOtherClosings(input.body.trim(), issue, repo));
  const closes = new RegExp(`\\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\\s*:?\\s+#${issue}\\b`, "i");
  if (!closes.test(body)) body += `\n\nCloses #${issue}`;
  if (!body.includes(AGENT_SENTENCE)) body += `\n\n${AGENT_SENTENCE}`;
  return `${body}\n\nRun: ${runUrl} (model \`${shown(model)}\`).\n`;
}

/**
 * One line of title: no line breaks, no control characters, no mention, and no closing keyword
 * for another issue. A squash merge makes the title the commit's subject, which closes what it names.
 */
export function finalTitle(title: string, issue: number, repo: string): string {
  const oneLine = shown(title.replace(/\s+/g, " ").trim());
  const line = withoutMentions(withoutOtherClosings(oneLine, issue, repo));
  return line.length > MAX_TITLE ? line.slice(0, MAX_TITLE) : line;
}

export interface Plan {
  /** Whether a change is ready for the guard. */
  ready: boolean;
  /** Why not, in words for the maintainer. Null when ready. */
  reason: string | null;
  issue: number;
  branch: string | null;
  /** The commit fetched from the bundle: what the guard judges and what is pushed. */
  sha: string | null;
  title: string | null;
  model: string | null;
  session: Session;
  /** The model's report, cut to a length a comment can hold. */
  report: string | null;
}

const NO_SESSION: Session = {
  subtype: null,
  isError: null,
  turns: null,
  durationMs: null,
  model: null,
};

function sessionOf(value: unknown): Session {
  if (typeof value !== "object" || value === null) return NO_SESSION;
  const fields = value as Record<string, unknown>;
  return {
    subtype: text(fields.subtype),
    isError: typeof fields.isError === "boolean" ? fields.isError : null,
    turns: count(fields.turns),
    durationMs: count(fields.durationMs),
    model: text(fields.model),
  };
}

/**
 * What the publish job may do with a handoff file's text, before any git is read. Everything in the
 * file is untrusted: the issue and the base come from the gate and the workflow, never from it.
 */
export function readHandoff(
  json: string | null,
  expected: { issue: number; base: string; repo: string },
): Plan & { body: string | null } {
  const plan = (
    reason: string | null,
    more: Partial<Plan & { body: string | null }> = {},
  ): Plan & { body: string | null } => ({
    ready: reason === null,
    reason,
    issue: expected.issue,
    branch: null,
    sha: null,
    title: null,
    model: null,
    session: NO_SESSION,
    report: null,
    body: null,
    ...more,
  });
  if (json === null) {
    return plan(
      "the build job left no result: it failed, timed out or was cancelled before it could",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return plan("the build job's result is not JSON");
  }
  if (typeof parsed !== "object" || parsed === null) return plan("the build job's result is empty");
  const fields = parsed as Record<string, unknown>;
  const session = sessionOf(fields.session);
  const model = text(fields.model);
  const answer = answerFrom(JSON.stringify(fields.answer ?? null));
  const report = answer ? shownBlock(answer.report, MAX_REPORT) : null;
  const known = { session, model, report };
  if (fields.schema !== SCHEMA) return plan("the build job's result has another format", known);
  if (fields.issue !== expected.issue) {
    return plan("the build job's result is for another issue", known);
  }
  if (fields.base !== expected.base) {
    return plan("the build job's result starts from another commit of main", known);
  }
  if (!answer) {
    const stopped = text(fields.stopped);
    const how = session.subtype ? ` (the session ended with "${shown(session.subtype)}")` : "";
    return plan(
      stopped
        ? shown(stopped)
        : `the model ended without its final answer${how}, so there is no pull request title or description`,
      known,
    );
  }
  if (answer.status === "stopped") {
    return plan("the model stopped without a change to publish; its report is below", known);
  }
  const branch = text(fields.branch) ?? "";
  if (branch.length > 80 || !branchPattern(expected.issue).test(branch)) {
    return plan(`the branch is not agent/issue-${expected.issue}-<slug>`, known);
  }
  const title = finalTitle(answer.title, expected.issue, expected.repo);
  if (title === "") return plan("the model returned no pull request title", known);
  if (answer.body.trim() === "") return plan("the model returned no description", known);
  if (answer.body.length > MAX_BODY) {
    return plan(`the description is longer than ${MAX_BODY} characters`, known);
  }
  if (typeof fields.commits !== "number" || fields.commits < 1) {
    return plan("the model said ready, but the branch has no commit", known);
  }
  return plan(null, { ...known, branch, title, body: answer.body });
}

/** Untrusted text of several lines, without control characters, cut to `most` characters. */
export function shownBlock(value: string, most: number): string {
  const clean = [...value]
    .map((char) => {
      const code = char.codePointAt(0) ?? 0;
      return (code < 0x20 && char !== "\n" && char !== "\t") || code === 0x7f ? " " : char;
    })
    .join("")
    .trim();
  return clean.length > most ? `${clean.slice(0, most)}…` : clean;
}

// ---------------------------------------------------------------------------------------------
// pack and unpack
// ---------------------------------------------------------------------------------------------

export interface PackInput {
  dir: string;
  base: string;
  branch: string;
  issue: number;
  model: string;
  structuredOutput: string | undefined;
  executionFile: string | undefined;
  /** Why the model did not run or has no answer, when a step before this one knows. */
  stopped: string | undefined;
}

export function pack(input: PackInput, git: Git): Handoff {
  mkdirSync(input.dir, { recursive: true });
  let head: string | null = null;
  let commits = 0;
  try {
    head = git(["rev-parse", "--verify", `refs/heads/${input.branch}^{commit}`]).trim();
    commits = Number(git(["rev-list", "--count", `${input.base}..${head}`]).trim());
  } catch {
    head = null;
  }
  if (head !== null && commits > 0) {
    git([
      "bundle",
      "create",
      join(input.dir, "work.bundle"),
      `${input.base}..refs/heads/${input.branch}`,
    ]);
  }
  const execution =
    input.executionFile && existsSync(input.executionFile)
      ? readFileSync(input.executionFile, "utf8")
      : null;
  const handoff: Handoff = {
    schema: SCHEMA,
    issue: input.issue,
    branch: input.branch,
    model: input.model,
    base: input.base,
    head,
    commits,
    session: sessionFrom(execution),
    answer: answerFrom(input.structuredOutput),
    stopped: input.stopped && input.stopped.trim() !== "" ? input.stopped.trim() : null,
  };
  writeFileSync(join(input.dir, "handoff.json"), `${JSON.stringify(handoff, null, 2)}\n`);
  return handoff;
}

export interface UnpackInput {
  dir: string;
  out: string;
  base: string;
  issue: number;
  repo: string;
  runUrl: string;
}

/** Checks the handoff, fetches the bundle into refs/agent-run/head, and writes the plan. */
export function unpack(input: UnpackInput, git: Git): Plan {
  mkdirSync(input.out, { recursive: true });
  const file = join(input.dir, "handoff.json");
  let json: string | null = null;
  if (existsSync(file)) {
    if (statSync(file).size > MAX_HANDOFF_BYTES) {
      throw new ReadError("Could not read the build job's result: the file is too large");
    }
    json = readFileSync(file, "utf8");
  }
  const { body, ...read } = readHandoff(json, {
    issue: input.issue,
    base: input.base,
    repo: input.repo,
  });
  let plan: Plan = read;
  if (plan.ready && plan.branch !== null && body !== null) {
    const bundle = join(input.dir, "work.bundle");
    const refuse = (reason: string): Plan => ({ ...plan, ready: false, reason, sha: null });
    if (!existsSync(bundle)) {
      plan = refuse("the build job's result has no commits with it");
    } else if (statSync(bundle).size > MAX_BUNDLE_BYTES) {
      plan = refuse(`the commits are larger than ${MAX_BUNDLE_BYTES / 1_000_000} MB`);
    } else {
      try {
        git(["bundle", "verify", "--quiet", bundle]);
        git([
          "-c",
          "fetch.fsckObjects=true",
          "fetch",
          "--no-tags",
          "--no-recurse-submodules",
          bundle,
          `+refs/heads/${plan.branch}:refs/agent-run/head`,
        ]);
        const sha = git(["rev-parse", "--verify", "refs/agent-run/head^{commit}"]).trim();
        const ancestor = git(["merge-base", input.base, sha]).trim();
        if (ancestor !== input.base) {
          plan = refuse("the commits do not start from the commit of main the run started from");
        } else {
          plan = { ...plan, sha };
          writeFileSync(
            join(input.out, "pr-body.md"),
            finalBody({
              body,
              issue: input.issue,
              repo: input.repo,
              model: plan.model ?? "unknown",
              runUrl: input.runUrl,
            }),
          );
        }
      } catch (error) {
        const message =
          error instanceof Error ? (error.message.split("\n")[0] ?? "") : String(error);
        plan = refuse(
          `the commits could not be read from the build job's file (${shown(message)})`,
        );
      }
    }
  }
  writeFileSync(join(input.out, "plan.json"), `${JSON.stringify(plan, null, 2)}\n`);
  return plan;
}

// ---------------------------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------------------------

/** Said when the step that sets up the sandbox of the model's commands failed. */
export const NO_SANDBOX =
  "the model was not started: the sandbox its commands run in could not be set up (the step before the model in the build job says why)";

/**
 * Why the model never ran: the task step's own reason when that step did not succeed, or the
 * failure of the step that sets up the sandbox.
 */
export function stoppedFrom(env: NodeJS.ProcessEnv): string | undefined {
  if (!env.TASK_OUTCOME || env.TASK_OUTCOME === "success") {
    return env.SANDBOX_OUTCOME === "failure" ? NO_SANDBOX : undefined;
  }
  let reason: unknown;
  try {
    const lines = readFileSync(env.TASK_FILE ?? "", "utf8")
      .trim()
      .split("\n");
    reason = (JSON.parse(lines[lines.length - 1] ?? "") as { reason?: unknown }).reason;
  } catch {
    reason = undefined;
  }
  return typeof reason === "string" && reason !== ""
    ? `the run's task could not be prepared: ${reason}`
    : "the run's task could not be prepared (the Task step of the build job says why)";
}

function argument(argv: readonly string[], name: string): string {
  const index = argv.indexOf(name);
  const value = index >= 0 ? argv[index + 1] : undefined;
  if (value === undefined || value === "") throw new ReadError(`Pass ${name} <value>.`);
  return value;
}

export function main(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  git: Git = gitIn(process.cwd()),
): { exitCode: 0 | 1 | 2; line: string } {
  try {
    const issue = Number(argument(argv, "--issue"));
    if (!Number.isInteger(issue) || issue <= 0) throw new ReadError("--issue is not a number.");
    if (argv[0] === "pack") {
      const handoff = pack(
        {
          dir: argument(argv, "--dir"),
          base: argument(argv, "--base"),
          branch: argument(argv, "--branch"),
          issue,
          model: argument(argv, "--model"),
          structuredOutput: env.STRUCTURED_OUTPUT,
          executionFile: env.EXECUTION_FILE,
          stopped: stoppedFrom(env),
        },
        git,
      );
      const { answer, ...rest } = handoff;
      return { exitCode: 0, line: JSON.stringify({ ...rest, answer: answer?.status ?? null }) };
    }
    if (argv[0] === "unpack") {
      const plan = unpack(
        {
          dir: argument(argv, "--dir"),
          out: argument(argv, "--out"),
          base: argument(argv, "--base"),
          issue,
          repo: env.GITHUB_REPOSITORY ?? "",
          runUrl: `${env.GITHUB_SERVER_URL ?? "https://github.com"}/${env.GITHUB_REPOSITORY ?? ""}/actions/runs/${env.GITHUB_RUN_ID ?? ""}`,
        },
        git,
      );
      const { report, ...rest } = plan;
      return {
        exitCode: plan.ready ? 0 : 1,
        line: JSON.stringify({ ...rest, reportChars: report?.length ?? 0 }),
      };
    }
    throw new ReadError("Say pack or unpack.");
  } catch (error) {
    if (!(error instanceof ReadError)) throw error;
    return { exitCode: 2, line: JSON.stringify({ ready: false, couldNotRead: error.message }) };
  }
}

if (require.main === module) {
  const result = main(process.argv.slice(2), process.env);
  console.log(result.line);
  process.exitCode = result.exitCode;
}
