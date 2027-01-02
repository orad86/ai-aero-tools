import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { gitIn, main as guard } from "../../scripts/developer-guard";
import {
  AGENT_SENTENCE,
  answerFrom,
  branchPattern,
  finalBody,
  finalTitle,
  main,
  readHandoff,
  NO_SANDBOX,
  SCHEMA,
  sessionFrom,
  shownBlock,
  stoppedFrom,
  withoutMentions,
  withoutOtherClosings,
  type Handoff,
  type Plan,
} from "../../scripts/developer-handoff";
import { tempRepo, type TempRepo } from "../helpers/temp-git";

// execution-review.json: the two records a real session of this action wrote about itself (run
// 53203261450 of "Claude review" in orad86/ai-aero-tools, 2027-01-01), copied from the run's log as
// the action printed them, in the list the action's execution file holds them in
// (base-action/src/run-claude-sdk.ts at v1.0.298). The other records of that session are left out.
const EXECUTION = readFileSync(
  join(__dirname, "../fixtures/developer-build/execution-review.json"),
  "utf8",
);
const REPO = "orad86/ai-aero-tools";
const RUN_URL = `https://github.com/${REPO}/actions/runs/1`;
const BASE = "a".repeat(40);
const ANSWER = {
  status: "ready",
  title: "Examples: call the tools from Python",
  body: "Adds the example.\n\nCloses #87",
  report: "CI set passed.",
};

const handoff = (change: Partial<Handoff> | Record<string, unknown> = {}): string =>
  JSON.stringify({
    schema: SCHEMA,
    issue: 87,
    branch: "agent/issue-87-examples",
    model: "claude-sonnet-5-6",
    base: BASE,
    head: "b".repeat(40),
    commits: 2,
    session: sessionFrom(EXECUTION),
    answer: ANSWER,
    stopped: null,
    ...change,
  });
const read = (change?: Parameters<typeof handoff>[0]) =>
  readHandoff(handoff(change), { issue: 87, base: BASE, repo: REPO });

describe("sessionFrom", () => {
  it("reads the model, the turns and the duration from a real session's records", () => {
    expect(sessionFrom(EXECUTION)).toEqual({
      subtype: "success",
      isError: false,
      turns: 8,
      durationMs: 34003,
      model: "claude-sonnet-5-5",
    });
  });

  it("takes the last result, and reports what is missing as null", () => {
    const two = JSON.stringify([
      { type: "result", subtype: "success", num_turns: 3 },
      { type: "assistant" },
      { type: "result", subtype: "error_max_turns", is_error: true, num_turns: 200 },
    ]);
    expect(sessionFrom(two)).toEqual({
      subtype: "error_max_turns",
      isError: true,
      turns: 200,
      durationMs: null,
      model: null,
    });
  });

  it("reports nothing for a file that is missing, not JSON, not a list, or holds other types", () => {
    const none = { subtype: null, isError: null, turns: null, durationMs: null, model: null };
    for (const text of [null, "", "{", '{"type":"result"}', '[1, null, "x"]']) {
      expect(sessionFrom(text)).toEqual(none);
    }
    const odd = JSON.stringify([{ type: "result", num_turns: "8", duration_ms: -1, subtype: 7 }]);
    expect(sessionFrom(odd)).toEqual(none);
  });
});

describe("answerFrom", () => {
  it("reads the model's answer", () => {
    expect(answerFrom(JSON.stringify(ANSWER))).toEqual(ANSWER);
    expect(answerFrom('{"status":"stopped","report":"The issue is unclear."}')).toEqual({
      status: "stopped",
      title: "",
      body: "",
      report: "The issue is unclear.",
    });
  });

  it("is null without a status it knows", () => {
    for (const text of [undefined, "", "null", "[]", "not json", '{"status":"done"}', '"ready"']) {
      expect(answerFrom(text)).toBeNull();
    }
  });
});

describe("the pull request's title and description", () => {
  it("adds the closing line, the sentence that an agent wrote it, and the run", () => {
    const body = finalBody({
      body: "Adds the example.",
      issue: 87,
      repo: REPO,
      model: "claude-sonnet-5-6",
      runUrl: RUN_URL,
    });
    expect(body).toBe(
      `Adds the example.\n\nCloses #87\n\n${AGENT_SENTENCE}\n\nRun: ${RUN_URL} (model \`claude-sonnet-5-6\`).\n`,
    );
  });

  it("adds neither twice", () => {
    const body = finalBody({
      body: `Fixes #87.\n\n${AGENT_SENTENCE}`,
      issue: 87,
      repo: REPO,
      model: "m",
      runUrl: RUN_URL,
    });
    expect(body.match(/#87/g)).toHaveLength(1);
    expect(body.split(AGENT_SENTENCE)).toHaveLength(2);
  });

  it("does not take a closing line for another issue for the run's own", () => {
    const body = finalBody({
      body: "Closes #870 as well.",
      issue: 87,
      repo: REPO,
      model: "m",
      runUrl: RUN_URL,
    });
    expect(body).toContain("Closes issue 870 as well.");
    expect(body).toContain("\n\nCloses #87\n");
  });

  it("makes a closing keyword for another issue plain words, and keeps the run's own", () => {
    const text = `Closes #87. Fixes #80, resolves other/repo#3 and closes https://github.com/${REPO}/issues/94.`;
    expect(withoutOtherClosings(text, 87, REPO)).toBe(
      "Closes #87. Fixes issue 80, resolves issue 3 of other/repo and closes issue 94.",
    );
  });

  it("does the same for GH-12 and for a keyword with no space after it", () => {
    expect(withoutOtherClosings("Closes GH-45, closes GH-87, fixes#80", 87, REPO)).toBe(
      "Closes issue 45, closes GH-87, fixes issue 80",
    );
    expect(finalTitle("Resolve GH-45", 87, REPO)).toBe("Resolve issue 45");
  });

  it("keeps a mention from notifying anyone, and leaves an address and code alone", () => {
    expect(withoutMentions("Thanks @orad86 and @a-team/reviewers.")).toBe(
      "Thanks @\u200borad86 and @\u200ba-team/reviewers.",
    );
    expect(withoutMentions("@first in line")).toBe("@\u200bfirst in line");
    expect(withoutMentions("mail a@b.example, run `@types/node`")).toBe(
      "mail a@b.example, run `@types/node`",
    );
  });

  it("makes the title one line of at most 150 characters, with no mention", () => {
    expect(finalTitle("  Fix the\nroute\u0007 for @orad86  ", 87, REPO)).toBe(
      "Fix the route? for @\u200borad86",
    );
    expect(finalTitle("x".repeat(400), 87, REPO)).toHaveLength(150);
    expect(finalTitle(" \n ", 87, REPO)).toBe("");
  });

  it("keeps a title from closing another issue when it becomes a squash commit's subject", () => {
    expect(finalTitle("Fixes #45: tidy the tool", 87, REPO)).toBe("Fixes issue 45: tidy the tool");
    expect(finalTitle("Examples in Python (closes #87, resolves other/repo#3)", 87, REPO)).toBe(
      "Examples in Python (closes #87, resolves issue 3 of other/repo)",
    );
    expect(read({ answer: { ...ANSWER, title: "Fix #45 and #87" } }).title).toBe(
      "Fix issue 45 and #87",
    );
  });

  it("shows a report without control characters, cut to the length asked for", () => {
    expect(shownBlock("a\u0000b\nc\td\u001b[31m", 100)).toBe("a b\nc\td [31m");
    expect(shownBlock("x".repeat(50), 10)).toBe(`${"x".repeat(10)}…`);
  });
});

describe("branchPattern", () => {
  it("accepts only agent/issue-<n>-<slug> for the run's own issue", () => {
    const pattern = branchPattern(87);
    expect(pattern.test("agent/issue-87-examples-call-the-tools")).toBe(true);
    for (const name of [
      "main",
      "agent/issue-870-examples",
      "agent/issue-8-examples",
      "agent/issue-87-",
      "agent/issue-87-Examples",
      "agent/issue-87-a..b",
      "agent/issue-87-a b",
      "agent/issue-87-a/../../main",
      "refs/heads/agent/issue-87-a",
      "agent/issue-87-a\n",
    ]) {
      expect(pattern.test(name), name).toBe(false);
    }
  });
});

describe("readHandoff", () => {
  it("is ready for a result that is whole", () => {
    expect(read()).toMatchObject({
      ready: true,
      reason: null,
      issue: 87,
      branch: "agent/issue-87-examples",
      title: ANSWER.title,
      body: ANSWER.body,
      model: "claude-sonnet-5-6",
      report: "CI set passed.",
      session: { turns: 8, durationMs: 34003 },
    });
  });

  it("says the build job left nothing when there is no file", () => {
    const plan = readHandoff(null, { issue: 87, base: BASE, repo: REPO });
    expect(plan.ready).toBe(false);
    expect(plan.reason).toMatch(/^the build job left no result/);
    expect(plan.issue).toBe(87);
  });

  it.each([
    ["not JSON", "{", "the build job's result is not JSON"],
    ["empty", "null", "the build job's result is empty"],
    ["another format", handoff({ schema: 2 }), "the build job's result has another format"],
    ["another issue", handoff({ issue: 88 }), "the build job's result is for another issue"],
    [
      "another base",
      handoff({ base: "c".repeat(40) }),
      "the build job's result starts from another commit of main",
    ],
  ])("refuses a result that is %s", (_name, json, reason) => {
    expect(readHandoff(json, { issue: 87, base: BASE, repo: REPO })).toMatchObject({
      ready: false,
      reason,
    });
  });

  it("takes the issue and the base from the workflow, never from the file", () => {
    const plan = readHandoff(handoff({ issue: 1 }), { issue: 87, base: BASE, repo: REPO });
    expect(plan.issue).toBe(87);
    expect(plan.ready).toBe(false);
  });

  it("gives the build job's reason when the model never ran, on one line", () => {
    const plan = read({
      answer: null,
      stopped: "the run's task could not be prepared:\nPace is pause.",
    });
    expect(plan.reason).toBe("the run's task could not be prepared:?Pace is pause.");
  });

  it("says how the session ended when the model gave no final answer", () => {
    const session = { ...sessionFrom(EXECUTION), subtype: "error_max_turns" };
    expect(read({ answer: null, session }).reason).toBe(
      'the model ended without its final answer (the session ended with "error_max_turns"), so there is no pull request title or description',
    );
    expect(read({ answer: { status: "done" } }).ready).toBe(false);
  });

  it("keeps the report when the model stopped, and publishes nothing", () => {
    const plan = read({
      answer: { ...ANSWER, status: "stopped", report: "The issue is unclear." },
    });
    expect(plan).toMatchObject({
      ready: false,
      reason: "the model stopped without a change to publish; its report is below",
      report: "The issue is unclear.",
      branch: null,
    });
  });

  it.each([
    ["main", "the branch is not agent/issue-87-<slug>"],
    ["agent/issue-88-x", "the branch is not agent/issue-87-<slug>"],
    [`agent/issue-87-${"x".repeat(80)}`, "the branch is not agent/issue-87-<slug>"],
  ])("refuses the branch %s", (branch, reason) => {
    expect(read({ branch })).toMatchObject({ ready: false, reason });
  });

  it("refuses an answer with no title, no description, too long a description, or no commit", () => {
    expect(read({ answer: { ...ANSWER, title: " \n" } }).reason).toBe(
      "the model returned no pull request title",
    );
    expect(read({ answer: { ...ANSWER, body: "  " } }).reason).toBe(
      "the model returned no description",
    );
    expect(read({ answer: { ...ANSWER, body: "x".repeat(60_001) } }).reason).toBe(
      "the description is longer than 60000 characters",
    );
    expect(read({ commits: 0 }).reason).toBe("the model said ready, but the branch has no commit");
    expect(read({ commits: "2" }).ready).toBe(false);
  });

  it("cuts the report to what a comment can hold", () => {
    expect(read({ answer: { ...ANSWER, report: "r".repeat(9000) } }).report).toHaveLength(4001);
  });
});

describe("stoppedFrom", () => {
  let dir: string | undefined;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  it("is nothing when the task step succeeded or did not say", () => {
    expect(stoppedFrom({ TASK_OUTCOME: "success" })).toBeUndefined();
    expect(stoppedFrom({})).toBeUndefined();
  });

  it("gives the task step's own reason, from the last line it printed", () => {
    dir = mkdtempSync(join(tmpdir(), "developer-test-"));
    const file = join(dir, "task.json");
    writeFileSync(file, 'npm warn x\n{"ready":false,"refused":true,"reason":"Pace is pause."}\n');
    expect(stoppedFrom({ TASK_OUTCOME: "failure", TASK_FILE: file })).toBe(
      "the run's task could not be prepared: Pace is pause.",
    );
    expect(stoppedFrom({ TASK_OUTCOME: "failure", TASK_FILE: join(dir, "none") })).toMatch(
      /could not be prepared \(the Task step/,
    );
    expect(stoppedFrom({ TASK_OUTCOME: "skipped" })).toMatch(/could not be prepared/);
  });

  it("says the model was not started when its sandbox could not be set up", () => {
    expect(stoppedFrom({ TASK_OUTCOME: "success", SANDBOX_OUTCOME: "failure" })).toBe(NO_SANDBOX);
    expect(NO_SANDBOX).toMatch(/^the model was not started: the sandbox/);
    // Only a failure of that step: it is skipped when the task failed, and the task's reason wins.
    expect(stoppedFrom({ TASK_OUTCOME: "success", SANDBOX_OUTCOME: "success" })).toBeUndefined();
    expect(stoppedFrom({ TASK_OUTCOME: "success", SANDBOX_OUTCOME: "skipped" })).toBeUndefined();
    expect(stoppedFrom({ TASK_OUTCOME: "failure", SANDBOX_OUTCOME: "skipped" })).toMatch(
      /could not be prepared/,
    );
  });
});

describe("pack and unpack, on real git repositories", () => {
  let build: TempRepo | undefined;
  let publish: TempRepo | undefined;
  let dir: string | undefined;
  afterEach(() => {
    build?.remove();
    publish?.remove();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const ENV = { GITHUB_REPOSITORY: REPO, GITHUB_RUN_ID: "1" };
  const BRANCH = "agent/issue-87-examples";

  /** Two clones of one repository, as the two jobs have them: `build` with the run's commits. */
  function started(commits: (repo: TempRepo) => void = () => undefined) {
    build = tempRepo();
    build.write("README.md", "# x\n");
    build.write("src/a.ts", "export const a = 1;\n");
    const base = build.commit("base");
    publish = tempRepo();
    publish.git(["fetch", "--quiet", build.dir, "main"]);
    publish.git(["reset", "--quiet", "--hard", "FETCH_HEAD"]);
    build.git(["checkout", "--quiet", "-b", BRANCH]);
    commits(build);
    dir = mkdtempSync(join(tmpdir(), "developer-handoff-"));
    return { base, handoffDir: join(dir, "handoff"), out: join(dir, "out") };
  }
  const packed = (base: string, handoffDir: string, env: NodeJS.ProcessEnv = {}) =>
    main(
      [
        "pack",
        "--dir",
        handoffDir,
        "--base",
        base,
        "--branch",
        BRANCH,
        "--issue",
        "87",
        "--model",
        "claude-sonnet-5-6",
      ],
      { STRUCTURED_OUTPUT: JSON.stringify(ANSWER), ...env },
      gitIn(build?.dir ?? ""),
    );
  const unpacked = (base: string, handoffDir: string, out: string) =>
    main(
      ["unpack", "--dir", handoffDir, "--base", base, "--issue", "87", "--out", out],
      ENV,
      gitIn(publish?.dir ?? ""),
    );

  it("carries the run's commits to the other clone, where the guard can judge them", () => {
    const { base, handoffDir, out } = started((repo) => {
      repo.write("examples/python/README.md", "# Python\n");
      repo.commit("docs: a Python example\n\nCloses #87");
      repo.write("src/a.ts", "export const a = 2;\n");
      repo.commit("second");
    });
    const execution = join(dir ?? "", "execution.json");
    writeFileSync(execution, EXECUTION);
    const pack = packed(base, handoffDir, { EXECUTION_FILE: execution });
    expect(pack.exitCode).toBe(0);
    const head = build?.git(["rev-parse", BRANCH]).trim();
    expect(JSON.parse(pack.line)).toMatchObject({ issue: 87, commits: 2, head, answer: "ready" });
    // The line for the log carries the answer's status, never its text.
    expect(pack.line).not.toContain(ANSWER.body);

    const unpack = unpacked(base, handoffDir, out);
    expect(unpack.exitCode).toBe(0);
    const plan = JSON.parse(readFileSync(join(out, "plan.json"), "utf8")) as Plan;
    expect(plan).toMatchObject({
      ready: true,
      issue: 87,
      branch: BRANCH,
      sha: head,
      title: ANSWER.title,
      model: "claude-sonnet-5-6",
      session: { turns: 8, model: "claude-sonnet-5-5" },
    });
    expect(publish?.git(["rev-parse", "refs/agent-run/head"]).trim()).toBe(head);
    // Fetched, never checked out: the other clone's files are main's.
    expect(publish?.git(["rev-parse", "HEAD"]).trim()).toBe(base);
    expect(existsSync(join(publish?.dir ?? "", "examples"))).toBe(false);
    expect(readFileSync(join(out, "pr-body.md"), "utf8")).toBe(
      `Adds the example.\n\nCloses #87\n\n${AGENT_SENTENCE}\n\nRun: ${RUN_URL} (model \`claude-sonnet-5-6\`).\n`,
    );

    const verdict = guard(
      ["--base", base, "--head", "refs/agent-run/head", "--issue", "87", "--repo", REPO],
      gitIn(publish?.dir ?? ""),
    );
    expect(verdict.exitCode).toBe(0);
    expect(verdict.verdict?.judged.to).toBe(plan.sha);
    expect(verdict.verdict?.counted).toMatchObject({ files: 2, commits: 2 });
  });

  it("has nothing to publish when the model said ready and committed nothing", () => {
    const { base, handoffDir, out } = started();
    expect(JSON.parse(packed(base, handoffDir).line)).toMatchObject({ commits: 0 });
    expect(existsSync(join(handoffDir, "work.bundle"))).toBe(false);
    const unpack = unpacked(base, handoffDir, out);
    expect(unpack.exitCode).toBe(1);
    expect(JSON.parse(unpack.line)).toMatchObject({
      ready: false,
      reason: "the model said ready, but the branch has no commit",
    });
  });

  it("has nothing to publish when the model gave no answer, and says what the task step said", () => {
    const { base, handoffDir, out } = started();
    const task = join(dir ?? "", "task.json");
    writeFileSync(task, '{"ready":false,"refused":true,"reason":"Pace is pause."}\n');
    main(
      [
        "pack",
        "--dir",
        handoffDir,
        "--base",
        base,
        "--branch",
        "none",
        "--issue",
        "87",
        "--model",
        "not chosen",
      ],
      { TASK_OUTCOME: "failure", TASK_FILE: task },
      gitIn(build?.dir ?? ""),
    );
    const unpack = unpacked(base, handoffDir, out);
    expect(unpack.exitCode).toBe(1);
    expect(JSON.parse(unpack.line)).toMatchObject({
      ready: false,
      reason: "the run's task could not be prepared: Pace is pause.",
      sha: null,
    });
  });

  it("says the model was not started when the build job could not set up its sandbox", () => {
    const { base, handoffDir, out } = started();
    // The branch exists and the model never ran: no answer, no session, no commit.
    packed(base, handoffDir, {
      STRUCTURED_OUTPUT: "",
      TASK_OUTCOME: "success",
      SANDBOX_OUTCOME: "failure",
    });
    const unpack = unpacked(base, handoffDir, out);
    expect(unpack.exitCode).toBe(1);
    expect(JSON.parse(unpack.line)).toMatchObject({ ready: false, reason: NO_SANDBOX, sha: null });
  });

  it("refuses a result whose commits are missing, unreadable, or for another branch", () => {
    const { base, handoffDir, out } = started((repo) => {
      repo.write("src/a.ts", "export const a = 2;\n");
      repo.commit("change");
    });
    packed(base, handoffDir);
    const bundle = join(handoffDir, "work.bundle");
    const real = readFileSync(bundle);

    writeFileSync(bundle, "not a bundle");
    const broken = JSON.parse(unpacked(base, handoffDir, out).line) as Plan;
    expect(broken.ready).toBe(false);
    expect(broken.reason).toMatch(/^the commits could not be read from the build job's file/);
    expect(broken.sha).toBeNull();

    // The file names another branch than the one the bundle holds.
    writeFileSync(bundle, real);
    const file = join(handoffDir, "handoff.json");
    const original = readFileSync(file, "utf8");
    writeFileSync(file, original.replace(BRANCH, "agent/issue-87-other"));
    expect(unpacked(base, handoffDir, out).exitCode).toBe(1);

    writeFileSync(file, original);
    rmSync(bundle);
    expect(JSON.parse(unpacked(base, handoffDir, out).line)).toMatchObject({
      ready: false,
      reason: "the build job's result has no commits with it",
    });
    expect(existsSync(join(out, "pr-body.md"))).toBe(false);
  });

  it("refuses commits that do not start from the commit of main the run started from", () => {
    const { base, handoffDir, out } = started((repo) => {
      repo.write("src/a.ts", "export const a = 2;\n");
      repo.commit("change");
    });
    // The publish job's main has moved on since; the run's base is what both must agree on.
    publish?.write("src/b.ts", "export const b = 1;\n");
    const newer = publish?.commit("main moved") ?? "";
    packed(base, handoffDir);
    const wrongBase = main(
      ["unpack", "--dir", handoffDir, "--base", newer, "--issue", "87", "--out", out],
      ENV,
      gitIn(publish?.dir ?? ""),
    );
    expect(wrongBase.exitCode).toBe(1);
    expect(JSON.parse(wrongBase.line)).toMatchObject({
      reason: "the build job's result starts from another commit of main",
    });
    // A handoff that claims the newer base, with commits that do not contain it.
    const file = join(handoffDir, "handoff.json");
    writeFileSync(file, readFileSync(file, "utf8").replace(base, newer));
    const lying = main(
      ["unpack", "--dir", handoffDir, "--base", newer, "--issue", "87", "--out", out],
      ENV,
      gitIn(publish?.dir ?? ""),
    );
    expect(JSON.parse(lying.line)).toMatchObject({
      ready: false,
      reason: "the commits do not start from the commit of main the run started from",
    });
  });

  it("exits 2 on a command it does not know or an argument that is missing", () => {
    expect(main(["pack", "--issue", "87"], {}).exitCode).toBe(2);
    expect(main(["unpack", "--issue", "x"], {}).exitCode).toBe(2);
    expect(main(["push", "--issue", "87"], {}).exitCode).toBe(2);
  });
});
