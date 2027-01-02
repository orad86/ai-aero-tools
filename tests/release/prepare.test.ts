import { evaluate } from "../../scripts/release/evaluate";
import type { WaitOptions } from "../../scripts/release/prepare";
import { collect, evaluateWaiting, parseArgs } from "../../scripts/release/prepare";
import { json, MAIN, mainRoutes, OTHER, readers, REPO } from "./fixtures";

const CHECK_RUNS = `repos/${REPO}/commits/${MAIN}/check-runs?per_page=100`;
const WORKFLOW_RUNS = `repos/${REPO}/actions/runs?head_sha=${MAIN}&per_page=100`;
const BRANCH = `repos/${REPO}/branches/main`;
const STATUS = `repos/${REPO}/commits/${MAIN}/status?per_page=100`;

function pendingRoutes(): Record<string, unknown> {
  return {
    ...mainRoutes(),
    [CHECK_RUNS]: [json("check-runs-pending.json")],
    [WORKFLOW_RUNS]: [json("workflow-runs-pending.json")],
  };
}

/**
 * A clock that only moves when the script sleeps. `onSleep` is what happens in the world meanwhile.
 * A wait that does not end fails the test instead of hanging it.
 */
function clock(
  waitMinutes: number,
  onSleep: (sleeps: number) => void = () => undefined,
): WaitOptions & { slept: number[]; logged: string[] } {
  let now = 0;
  const slept: number[] = [];
  const logged: string[] = [];
  return {
    waitMinutes,
    pollSeconds: 30,
    now: () => now,
    sleep: (milliseconds) => {
      slept.push(milliseconds);
      now += milliseconds;
      if (slept.length > 500) throw new Error("the wait did not end");
      onSleep(slept.length);
    },
    log: (line) => logged.push(line),
    slept,
    logged,
  };
}

describe("collect", () => {
  it("reads every file at the commit, and the tags, releases, npm versions and checks", () => {
    const state = collect(readers(), REPO, "main", MAIN);
    const sources = Object.entries(state).filter(([, value]) => typeof value === "object");
    expect(sources.map(([key]) => key)).toEqual([
      "packageJson",
      "packageLock",
      "serverJson",
      "changelog",
      "releaseWorkflow",
      "tags",
      "releases",
      "npmVersions",
      "changes",
      "branchHead",
      "checkRuns",
      "workflowRuns",
      "statuses",
    ]);
    expect(sources.filter(([, value]) => !(value as { ok: boolean }).ok)).toEqual([]);
    expect(state.tags.ok && state.tags.value).toHaveLength(17);
    expect(state.tags.ok && state.tags.value).toContain("v3.1.36");
    expect(state.checkRuns.ok && state.checkRuns.value).toHaveLength(13);
    expect(state.branchHead).toEqual({ ok: true, value: MAIN });
  });

  it("joins the pages of a long list of check runs", () => {
    const page = json<{ check_runs: unknown[] }>("check-runs-main.json");
    const routes = {
      ...mainRoutes(),
      [CHECK_RUNS]: [
        { total_count: 13, check_runs: page.check_runs.slice(0, 5) },
        { total_count: 13, check_runs: page.check_runs.slice(5) },
      ],
    };
    const state = collect(readers(routes), REPO, "main", MAIN);
    expect(state.checkRuns.ok && state.checkRuns.value).toHaveLength(13);
  });

  it("reads the commit statuses of every page: a failed one on the second page is not missed", () => {
    const status = (n: number, state: string) => ({ context: `ci/${n}`, state });
    const first = Array.from({ length: 100 }, (_, n) => status(n, "success"));
    const routes = {
      ...mainRoutes(),
      [STATUS]: [
        { state: "failure", total_count: 101, statuses: first },
        { state: "failure", total_count: 101, statuses: [status(100, "failure")] },
      ],
    };
    const state = collect(readers(routes), REPO, "main", MAIN);
    expect(state.statuses.ok && state.statuses.value).toHaveLength(101);
    const result = evaluate(state);
    expect(result.ready).toBe(false);
    expect(result.checks[6].evidence).toBe("failed: status ci/100 (failure)");
  });

  it("refuses a list that is shorter than GitHub says it is", () => {
    const page = json<{ check_runs: unknown[] }>("check-runs-main.json");
    const routes = {
      ...mainRoutes(),
      [CHECK_RUNS]: [{ total_count: 13, check_runs: page.check_runs.slice(0, 5) }],
      [STATUS]: [{ state: "success", total_count: 31, statuses: [] }],
    };
    const state = collect(readers(routes), REPO, "main", MAIN);
    expect(state.checkRuns).toEqual({ ok: false, error: "read 5 of 13 check_runs" });
    expect(state.statuses).toEqual({ ok: false, error: "read 0 of 31 statuses" });
    expect(evaluate(state).ready).toBe(false);
  });

  it("keeps the reason when GitHub or npm cannot be read, and the answer is then not ready", () => {
    const routes = mainRoutes();
    delete routes[`repos/${REPO}/releases?per_page=100`];
    const state = collect(readers(routes, new Error("npm view: ETIMEDOUT")), REPO, "main", MAIN);
    expect(state.releases).toEqual({
      ok: false,
      error: `gh api repos/${REPO}/releases?per_page=100: Not Found (HTTP 404)`,
    });
    expect(state.npmVersions).toEqual({ ok: false, error: "npm view: ETIMEDOUT" });
    const result = evaluate(state);
    expect(result.ready).toBe(false);
    // Without npm there is no last published version to compare with: the ninth check fails too.
    expect(result.checks.filter((check) => !check.pass).map((check) => check.id)).toEqual([
      "no-release",
      "not-on-npm",
      "ships-changed",
    ]);
  });
});

describe("evaluateWaiting", () => {
  it("does not wait when nothing is pending", () => {
    const time = clock(45);
    const all = readers();
    const result = evaluateWaiting(all, collect(all, REPO, "main", MAIN), time);
    expect(result.ready).toBe(true);
    expect(time.slept).toEqual([]);
  });

  it("waits for pending checks, reads them again, and is ready once they pass", () => {
    const routes = pendingRoutes();
    const all = readers(routes);
    const time = clock(45, (sleeps) => {
      if (sleeps === 3) Object.assign(routes, mainRoutes()); // the checks finish
    });
    const result = evaluateWaiting(all, collect(all, REPO, "main", MAIN), time);
    expect(time.slept).toEqual([30_000, 30_000, 30_000]);
    expect(time.logged[0]).toMatch(/^Waiting for: /);
    expect(result.ready).toBe(true);
  });

  it("gives up at the end of the wait: a check still pending means not ready", () => {
    const all = readers(pendingRoutes());
    const time = clock(2);
    const result = evaluateWaiting(all, collect(all, REPO, "main", MAIN), time);
    expect(time.slept).toEqual([30_000, 30_000, 30_000, 30_000]);
    expect(result.ready).toBe(false);
    expect(result.pending.length).toBeGreaterThan(0);
  });

  it("without a wait, a pending check is reported at once", () => {
    const all = readers(pendingRoutes());
    const time = clock(0);
    expect(evaluateWaiting(all, collect(all, REPO, "main", MAIN), time).ready).toBe(false);
    expect(time.slept).toEqual([]);
  });

  it("stops waiting when main moves: the commit can no longer be released", () => {
    const routes = pendingRoutes();
    const all = readers(routes);
    const time = clock(45, () => {
      routes[BRANCH] = { name: "main", commit: { sha: OTHER } };
    });
    const result = evaluateWaiting(all, collect(all, REPO, "main", MAIN), time);
    expect(time.slept).toHaveLength(1);
    expect(result.ready).toBe(false);
    expect(result.checks.filter((check) => !check.pass).map((check) => check.id)).toEqual([
      "checks-passed",
      "head-of-main",
    ]);
  });

  it("does not wait for checks when another check has already failed", () => {
    const routes = pendingRoutes();
    routes[BRANCH] = { name: "main", commit: { sha: OTHER } };
    const all = readers(routes);
    const time = clock(45);
    evaluateWaiting(all, collect(all, REPO, "main", MAIN), time);
    expect(time.slept).toEqual([]);
  });
});

describe("parseArgs", () => {
  it("files nothing unless --file is given", () => {
    expect(parseArgs([], {}).file).toBe(false);
    expect(parseArgs(["--dry-run"], {}).file).toBe(false);
    expect(parseArgs(["--file"], {}).file).toBe(true);
    expect(() => parseArgs(["--file", "--dry-run"], {})).toThrow("exclude each other");
  });

  it("takes the repository from GITHUB_REPOSITORY and validates the rest", () => {
    const options = parseArgs(["--commit", MAIN, "--wait-minutes", "45"], {
      GITHUB_REPOSITORY: "someone/fork",
    });
    expect(options).toMatchObject({ repo: "someone/fork", commit: MAIN, waitMinutes: 45 });
    expect(() => parseArgs(["--commit", "1a6742b"], {})).toThrow("full commit SHA");
    expect(() => parseArgs(["--wait-minutes", "soon"], {})).toThrow("number of minutes");
    expect(() => parseArgs(["--publish"], {})).toThrow("unknown or incomplete argument");
  });
});
