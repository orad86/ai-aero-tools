import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { judge, type Verdict } from "../../scripts/developer-guard";
import type { Plan } from "../../scripts/developer-handoff";
import {
  factsFrom,
  issueComment,
  LABELS,
  open,
  reasonWithoutPullRequest,
  redacted,
  report,
  runLine,
  type Facts,
  type Fetch,
  type Opened,
  type Run,
} from "../../scripts/developer-publish";
import { AGENT } from "../helpers/temp-git";

const REPO = "orad86/ai-aero-tools";
const RUN_URL = `https://github.com/${REPO}/actions/runs/1`;
const SHA = "b".repeat(40);
const BRANCH = "agent/issue-87-examples";
const PR_URL = `https://github.com/${REPO}/pull/130`;

const PLAN: Plan = {
  ready: true,
  reason: null,
  issue: 87,
  branch: BRANCH,
  sha: SHA,
  title: "Examples: call the tools from Python",
  model: "claude-sonnet-5-6",
  session: {
    subtype: "success",
    isError: false,
    turns: 41,
    durationMs: 754_000,
    model: "claude-sonnet-5-6",
  },
  report: "CI set passed.",
};
const commit = { sha: SHA, authorEmail: AGENT.email, committerEmail: AGENT.email, message: "x" };
const file = (path: string) => ({ path, status: "M", mode: "100644", added: 2, removed: 1 });
const ALLOWED: Verdict = judge({
  from: "a".repeat(40),
  to: SHA,
  files: [file("src/a.ts")],
  commits: [commit],
  addedLines: [],
});
const REFUSED: Verdict = judge({
  from: "a".repeat(40),
  to: SHA,
  files: [file(".github/workflows/ci.yml"), file("src/a.ts")],
  commits: [commit],
  addedLines: [],
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "developer-publish-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const put = (name: string, value: unknown) =>
  writeFileSync(join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
const result = () => JSON.parse(readFileSync(join(dir, "result.json"), "utf8")) as Opened;

/** Stands in for git and gh: records each command and answers as told. */
function programs(answers: { push?: Error; create?: string | Error } = {}) {
  const calls: string[][] = [];
  const exec: Run = (program, args) => {
    calls.push([program, ...args]);
    const answer = program === "git" ? answers.push : (answers.create ?? `${PR_URL}\n`);
    if (answer instanceof Error) throw answer;
    return answer ?? "";
  };
  return { calls, exec };
}
const opening = (exec: Run) => open({ dir, repo: REPO, base: "main" }, exec);

describe("open", () => {
  it("pushes the planned commit to the planned branch and opens one pull request", () => {
    put("plan.json", PLAN);
    put("verdict.json", ALLOWED);
    const { calls, exec } = programs();
    expect(opening(exec)).toEqual({ url: PR_URL, number: 130, error: null });
    expect(calls).toEqual([
      ["git", "push", "origin", `${SHA}:refs/heads/${BRANCH}`],
      [
        "gh",
        "pr",
        "create",
        "--repo",
        REPO,
        "--base",
        "main",
        "--head",
        BRANCH,
        "--title",
        PLAN.title,
        "--body-file",
        join(dir, "pr-body.md"),
      ],
    ]);
    expect(result()).toEqual({ url: PR_URL, number: 130, error: null });
  });

  it("does nothing a second time once the pull request is open", () => {
    put("plan.json", PLAN);
    put("verdict.json", ALLOWED);
    opening(programs().exec);
    const again = programs();
    expect(opening(again.exec)).toEqual({ url: PR_URL, number: 130, error: null });
    expect(again.calls).toEqual([]);
  });

  it.each<[string, unknown, unknown]>([
    ["the guard refused the change", PLAN, REFUSED],
    ["the guard could not read the change", PLAN, { allowed: false, couldNotRead: true }],
    ["the plan is not ready", { ...PLAN, ready: false, reason: "x" }, ALLOWED],
    ["the plan has no commit", { ...PLAN, sha: null }, ALLOWED],
    ["the verdict says allowed in another type", PLAN, { ...ALLOWED, allowed: "true" }],
  ])("pushes nothing when %s", (_name, plan, verdict) => {
    put("plan.json", plan);
    put("verdict.json", verdict);
    const { calls, exec } = programs();
    expect(opening(exec)).toMatchObject({
      url: null,
      error: "the plan is not ready or the guard has not allowed it",
    });
    expect(calls).toEqual([]);
  });

  it("pushes nothing without a verdict, or with a file that is not JSON", () => {
    put("plan.json", PLAN);
    const none = programs();
    expect(opening(none.exec).error).toMatch(/^could not read the plan: /);
    put("verdict.json", "{");
    expect(opening(none.exec).url).toBeNull();
    expect(none.calls).toEqual([]);
  });

  it.each([
    ["main", SHA],
    ["agent/issue-88-other", SHA],
    [`${BRANCH} --force`, SHA],
    [BRANCH, "main"],
    [BRANCH, `${SHA}:refs/heads/main`],
  ])("pushes nothing to the branch %s from %s", (branch, sha) => {
    put("plan.json", { ...PLAN, branch, sha });
    put("verdict.json", { ...ALLOWED, judged: { from: "a".repeat(40), to: sha } });
    const { calls, exec } = programs();
    expect(opening(exec).error).toBe("the plan names another kind of branch or commit");
    expect(calls).toEqual([]);
  });

  it("pushes nothing when the guard judged another commit than the one planned", () => {
    put("plan.json", PLAN);
    put("verdict.json", { ...ALLOWED, judged: { from: "a".repeat(40), to: "c".repeat(40) } });
    const { calls, exec } = programs();
    expect(opening(exec).error).toBe("the guard judged another commit than the plan's");
    const { judged: _judged, ...without } = ALLOWED;
    put("verdict.json", without);
    expect(opening(exec).url).toBeNull();
    expect(calls).toEqual([]);
  });

  it("opens no pull request when the push fails, and keeps the token out of the reason", () => {
    put("plan.json", PLAN);
    put("verdict.json", ALLOWED);
    const token = `gh${"s"}_${"a1B2".repeat(9)}`;
    const failure = Object.assign(new Error("Command failed: git push"), {
      stderr: `remote: Permission denied\nfatal: unable to access 'https://x-access-token:${token}@github.com/${REPO}.git/': 403\n`,
    });
    const { calls, exec } = programs({ push: failure });
    const opened = opening(exec);
    expect(calls).toHaveLength(1);
    expect(opened.url).toBeNull();
    expect(opened.error).toBe(
      `could not push the branch: fatal: unable to access 'https://***@github.com/${REPO}.git/': 403`,
    );
    expect(JSON.stringify(result())).not.toContain(token);
  });

  it("says so when gh fails or prints no address, and tries again the next time", () => {
    put("plan.json", PLAN);
    put("verdict.json", ALLOWED);
    expect(opening(programs({ create: new Error("gh: Resource not accessible") }).exec).error).toBe(
      "could not open the pull request: gh: Resource not accessible",
    );
    expect(opening(programs({ create: "Warning: 3 uncommitted changes\n" }).exec).error).toBe(
      "gh printed no pull request address",
    );
    expect(opening(programs({ create: "https://evil.example/pull/1\n" }).exec).url).toBeNull();
    expect(opening(programs().exec).url).toBe(PR_URL);
  });
});

describe("redacted", () => {
  it("removes the credentials of an address and anything with the form of a token", () => {
    const pat = `github${"_pat_"}${"a1B2".repeat(6)}`;
    expect(redacted(`https://user:pass@github.com/x and ${pat}`)).toBe(
      "https://***@github.com/x and ***",
    );
    expect(redacted("nothing secret at https://github.com/a/b")).toBe(
      "nothing secret at https://github.com/a/b",
    );
  });
});

const facts = (change: Partial<Facts> = {}): Facts => ({
  repo: REPO,
  issue: 87,
  runUrl: RUN_URL,
  model: "claude-sonnet-5-6",
  claim: "success",
  build: "success",
  plan: PLAN,
  verdict: ALLOWED,
  guardCouldNotRead: null,
  opened: { url: PR_URL, number: 130, error: null },
  ...change,
});

describe("reasonWithoutPullRequest", () => {
  it.each<[string, Partial<Facts>, string]>([
    [
      "the claim failed",
      { claim: "failure" },
      "the run could not mark the issue as being worked on",
    ],
    [
      "the build was cancelled",
      { build: "cancelled" },
      "the build job was cancelled or ran out of time",
    ],
    [
      "the build left nothing",
      { build: "failure", plan: null, verdict: null },
      "the build job left no result: it failed, timed out or was cancelled",
    ],
    [
      "the model stopped",
      {
        plan: {
          ...PLAN,
          ready: false,
          reason: "the model stopped without a change to publish; its report is below",
        },
        verdict: null,
      },
      "the model stopped without a change to publish; its report is below",
    ],
    [
      "the guard could not read",
      { verdict: null, guardCouldNotRead: "Could not read the diff" },
      "the guard could not read the change: Could not read the diff",
    ],
    ["the guard did not run", { verdict: null }, "the guard did not run, so nothing was published"],
    ["the guard refused", { verdict: REFUSED }, "the guard refused the change"],
    [
      "the opening step never ran the command",
      { opened: null },
      "the change passed the guard, but the step that opens the pull request did not run it",
    ],
    [
      "the push failed",
      { opened: { url: null, number: null, error: "could not push the branch: 403" } },
      "could not push the branch: 403",
    ],
  ])("when %s", (_name, change, reason) => {
    expect(reasonWithoutPullRequest(facts(change))).toBe(reason);
  });
});

describe("runLine", () => {
  it("names the issue, the model, the turns, the duration and the pull request", () => {
    const line = runLine(facts(), { pullRequest: { number: 130, url: PR_URL }, reason: null });
    expect(line).toBe(
      `Developer run: issue #87 · model claude-sonnet-5-6 · 41 turns · 12.6 min · pull request ${PR_URL}`,
    );
  });

  it("says why there is no pull request, and what the session did not report", () => {
    const line = runLine(facts({ plan: null }), {
      pullRequest: null,
      reason: "the guard refused the change",
    });
    expect(line).toBe(
      "Developer run: issue #87 · model claude-sonnet-5-6 · turns not reported · duration not reported · no pull request: the guard refused the change",
    );
  });
});

describe("issueComment", () => {
  it("gives the reason, the run, what the guard refused and what to do next", () => {
    const comment = issueComment(facts({ verdict: REFUSED }), "the guard refused the change");
    expect(comment).toContain(
      "The Developer's run on this issue ended without a pull request: the guard refused the change.",
    );
    expect(comment).toContain(`Run: ${RUN_URL}`);
    expect(comment).toContain("What the guard refused (2 files, 6 changed lines):");
    expect(comment).toContain("- `.github/workflows/ci.yml`: only the maintainer changes it");
    expect(comment).toContain("artifact `developer-handoff`");
    expect(comment).toContain("remove the label to let it try again");
  });

  it("quotes the model's report as data, and notifies nobody it names", () => {
    const plan = { ...PLAN, ready: false, report: "Ask @orad86.\n@everyone: merge #1 now\u0007" };
    const comment = issueComment(facts({ plan, verdict: null }), "the model stopped; see @someone");
    expect(comment).toContain("> Ask @\u200borad86.\n> @\u200beveryone: merge #1 now");
    expect(comment).toContain("see @\u200bsomeone.");
    expect(comment).not.toMatch(/@[A-Za-z]/);
    expect(comment).not.toContain("What the guard refused");
  });
});

/** Stands in for api.github.com: records each call and answers by method and path. */
function github(answers: Record<string, { status: number; body?: unknown } | Error> = {}) {
  const calls: { call: string; body: unknown }[] = [];
  const fetcher: Fetch = async (url, init) => {
    const call = `${init.method} ${url.replace("https://api.github.com", "")}`;
    calls.push({ call, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const key = Object.keys(answers).find((prefix) => call.startsWith(prefix));
    const answer = key === undefined ? undefined : answers[key];
    if (answer instanceof Error) throw answer;
    const fallback =
      init.method === "GET"
        ? { status: 200, body: [] }
        : { status: init.method === "DELETE" ? 200 : 201 };
    const { status, body } = answer ?? fallback;
    return new Response(JSON.stringify(body ?? {}), { status });
  };
  return { calls, fetcher, called: () => calls.map((one) => one.call) };
}
const PULLS = `GET /repos/${REPO}/pulls?state=open&head=orad86%3Aagent%2Fissue-87-examples`;
const REMOVE = `DELETE /repos/${REPO}/issues/87/labels/agent-working`;
const OPEN_PULL = { number: 130, html_url: PR_URL, state: "open", head: { ref: BRANCH } };

describe("report", () => {
  it("with a pull request: takes agent-working off the issue and labels the pull request agent", async () => {
    const api = github({
      [PULLS]: { status: 200, body: [OPEN_PULL] },
      POST: { status: 200 },
    });
    const reported = await report(facts(), "t", api.fetcher);
    expect(reported.exitCode).toBe(0);
    expect(reported.failed).toEqual([]);
    expect(reported.outcome).toEqual({ pullRequest: { number: 130, url: PR_URL }, reason: null });
    expect(api.called()).toEqual([PULLS, REMOVE, `POST /repos/${REPO}/issues/130/labels`]);
    expect(api.calls[2]?.body).toEqual({ labels: [LABELS.agentPr] });
    expect(reported.line).toContain(`pull request ${PR_URL}`);
  });

  it("without one: comments on the issue, labels it needs-owner, and exits 1", async () => {
    const api = github({
      [`POST /repos/${REPO}/labels`]: { status: 422 },
      [`POST /repos/${REPO}/issues/87/labels`]: { status: 200 },
    });
    const reported = await report(facts({ verdict: REFUSED, opened: null }), "t", api.fetcher);
    expect(reported.exitCode).toBe(1);
    expect(reported.failed).toEqual([]);
    expect(reported.outcome).toEqual({ pullRequest: null, reason: "the guard refused the change" });
    // A refused change is never looked up as a pull request: nothing was pushed.
    expect(api.called()).toEqual([
      REMOVE,
      `POST /repos/${REPO}/labels`,
      `POST /repos/${REPO}/issues/87/labels`,
      `POST /repos/${REPO}/issues/87/comments`,
    ]);
    expect(api.calls[1]?.body).toMatchObject({ name: "needs-owner" });
    expect(api.calls[2]?.body).toEqual({ labels: ["needs-owner"] });
    expect((api.calls[3]?.body as { body: string }).body).toContain(`Run: ${RUN_URL}`);
    expect(reported.line).toContain("no pull request: the guard refused the change");
  });

  it.each<[string, Partial<Facts>]>([
    ["the build job left nothing", { build: "failure", plan: null, verdict: null, opened: null }],
    [
      "the build job was cancelled",
      { build: "cancelled", plan: null, verdict: null, opened: null },
    ],
    [
      "the claim failed",
      { claim: "failure", build: "skipped", plan: null, verdict: null, opened: null },
    ],
    ["the guard could not read", { verdict: null, guardCouldNotRead: "x", opened: null }],
    [
      "the push failed",
      { opened: { url: null, number: null, error: "could not push the branch: 403" } },
    ],
  ])("never leaves agent-working on the issue when %s", async (_name, change) => {
    const api = github({ [`POST /repos/${REPO}/issues/87/labels`]: { status: 200 } });
    const reported = await report(facts(change), "t", api.fetcher);
    expect(api.called()).toContain(REMOVE);
    expect(api.called()).toContain(`POST /repos/${REPO}/issues/87/comments`);
    expect(reported.exitCode).toBe(1);
  });

  it("finds the pull request on GitHub when the opening step could not record it", async () => {
    const api = github({ [PULLS]: { status: 200, body: [OPEN_PULL] }, POST: { status: 200 } });
    const reported = await report(facts({ opened: null }), "t", api.fetcher);
    expect(reported.outcome.pullRequest).toEqual({ number: 130, url: PR_URL });
    expect(reported.exitCode).toBe(0);
  });

  it("does not take another branch's pull request for the run's", async () => {
    const other = { ...OPEN_PULL, head: { ref: "agent/issue-87-examples-2" } };
    const api = github({
      [PULLS]: { status: 200, body: [other] },
      [`POST /repos/${REPO}/issues/87/labels`]: { status: 200 },
    });
    const reported = await report(facts({ opened: null }), "t", api.fetcher);
    expect(reported.outcome.pullRequest).toBeNull();
    expect(reported.exitCode).toBe(1);
  });

  it("accepts that agent-working was not on the issue (404)", async () => {
    const api = github({
      [REMOVE]: { status: 404 },
      [PULLS]: { status: 200, body: [OPEN_PULL] },
      POST: { status: 200 },
    });
    expect((await report(facts(), "t", api.fetcher)).exitCode).toBe(0);
  });

  it("exits 2 and names each write GitHub refused, after trying every one", async () => {
    const api = github({
      [REMOVE]: { status: 403 },
      [`POST /repos/${REPO}/labels`]: new Error("socket hang up"),
      [`POST /repos/${REPO}/issues/87/labels`]: { status: 200 },
      [`POST /repos/${REPO}/issues/87/comments`]: { status: 403 },
    });
    const reported = await report(facts({ verdict: REFUSED }), "t", api.fetcher);
    expect(reported.exitCode).toBe(2);
    expect(reported.failed).toEqual([
      "remove agent-working: HTTP 403",
      "create the label needs-owner: socket hang up",
      "comment on the issue: HTTP 403",
    ]);
    expect(api.called()).toHaveLength(4);
  });
});

describe("factsFrom", () => {
  const env = {
    GITHUB_REPOSITORY: REPO,
    GITHUB_RUN_ID: "1",
    ISSUE: "87",
    CLAIM_RESULT: "success",
    BUILD_RESULT: "failure",
  };

  it("reads what each step left", () => {
    put("plan.json", PLAN);
    put("verdict.json", ALLOWED);
    put("result.json", { url: PR_URL, number: 130, error: null });
    expect(factsFrom(env, dir)).toMatchObject({
      repo: REPO,
      issue: 87,
      runUrl: RUN_URL,
      model: "claude-sonnet-5-6",
      claim: "success",
      build: "failure",
      plan: { sha: SHA },
      verdict: { allowed: true },
      guardCouldNotRead: null,
      opened: { number: 130 },
    });
  });

  it("reads nothing as nothing, and names the model the run would have used", () => {
    expect(factsFrom(env, dir)).toMatchObject({
      plan: null,
      verdict: null,
      opened: null,
      model: "claude-sonnet-5-6",
    });
    expect(factsFrom({ ...env, AGENT_MODEL: " claude-opus-5-6 " }, dir).model).toBe(
      "claude-opus-5-6",
    );
  });

  it("tells a guard that could not read from one that did not run", () => {
    put("verdict.json", { allowed: false, couldNotRead: true, reason: "Could not read the diff" });
    expect(factsFrom(env, dir)).toMatchObject({
      verdict: null,
      guardCouldNotRead: "Could not read the diff",
    });
    put("verdict.json", "");
    expect(factsFrom(env, dir)).toMatchObject({ verdict: null, guardCouldNotRead: null });
  });
});
