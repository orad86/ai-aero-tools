import type { CheckRun, RepoState, WorkflowRun } from "../../scripts/release/evaluate";
import {
  compareVersions,
  evaluate,
  DEVELOPER_WORKFLOW,
  OWN_WORKFLOW,
  parseChangelog,
  readReleaseWorkflow,
  renderReport,
} from "../../scripts/release/evaluate";
import { collect } from "../../scripts/release/prepare";
import { json, MAIN, mainRoutes, OTHER, readers, RELEASE_YML, REPO, text } from "./fixtures";

/** Main on 2027-01-01, read through collect() from the recorded answers. */
function mainState(change: Partial<RepoState> = {}): RepoState {
  return { ...collect(readers(), REPO, "main", MAIN), ...change };
}

function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}

function failedIds(state: RepoState): string[] {
  return evaluate(state)
    .checks.filter((check) => !check.pass)
    .map((check) => check.id);
}

const checkRuns = (name: string): CheckRun[] => json<{ check_runs: CheckRun[] }>(name).check_runs;
const workflowRuns = (name: string): WorkflowRun[] =>
  json<{ workflow_runs: WorkflowRun[] }>(name).workflow_runs;

describe("evaluate: main on 2027-01-01", () => {
  it("finds 3.1.38 unreleased and ready, with every check passing on its evidence", () => {
    const result = evaluate(mainState());
    expect(result.version).toBe("3.1.38");
    expect(result.tag).toBe("v3.1.38");
    expect(result.lastPublished).toBe("3.1.36");
    expect(result.checks.map((check) => [check.id, check.pass])).toEqual([
      ["manifests-agree", true],
      ["no-tag", true],
      ["no-release", true],
      ["not-on-npm", true],
      ["changelog-entry", true],
      ["release-workflow", true],
      ["checks-passed", true],
      ["head-of-main", true],
      ["ships-changed", true],
    ]);
    expect(result.ready).toBe(true);
    expect(result.released).toBe(false);
    expect(result.headline).toBe("Ready: v3.1.38 at 1a6742b can be published");
    const evidence = Object.fromEntries(result.checks.map((check) => [check.id, check.evidence]));
    expect(evidence["not-on-npm"]).toBe("the latest of the 18 versions on npm is 3.1.36");
    expect(evidence["changelog-entry"]).toBe('"## [3.1.38] - 2027-01-01"');
    expect(evidence["checks-passed"]).toContain("13 check runs completed");
    expect(evidence["checks-passed"]).toContain("not run: Dependency review skipped");
    expect(evidence["head-of-main"]).toBe(`main is at ${MAIN}`);
    expect(evidence["ships-changed"]).toBe(
      "3 of the 12 files changed since v3.1.36 ship: DATA-SOURCES.md, src/data/airports.ts, src/data/data-meta.ts",
    );
  });

  it("reports every check by name with pass or fail and its evidence", () => {
    const report = renderReport(evaluate(mainState({ branchHead: ok(OTHER) })));
    expect(report).toContain("| No tag v3.1.38 exists | pass | not among the 17 tags");
    expect(report).toContain(
      `| The commit is the head of main | FAIL | main has moved to ${OTHER}`,
    );
  });
});

describe("renderReport", () => {
  it("keeps evidence with a bar, a backslash or a line break inside its table cell", () => {
    const error = "gh api x: bad | worse \\ worst\nsecond line";
    const report = renderReport(evaluate(mainState({ tags: { ok: false, error } })));
    expect(report).toContain(
      "| FAIL | the tags could not be read: gh api x: bad \\| worse \\\\ worst second line |",
    );
  });
});

describe("evaluate: what makes a version not ready", () => {
  it("manifests disagree: server.json's image tag is behind", () => {
    const serverJson = text("server.json").replace(
      "ghcr.io/orad86/ai-aero-tools:3.1.38",
      "ghcr.io/orad86/ai-aero-tools:3.1.36",
    );
    const result = evaluate(mainState({ serverJson: ok(serverJson) }));
    expect(result.ready).toBe(false);
    expect(failedIds(mainState({ serverJson: ok(serverJson) }))).toEqual(["manifests-agree"]);
    expect(result.checks[0].evidence).toContain("server.json image tag 3.1.36");
    expect(result.checks[0].evidence).toContain("package.json 3.1.38");
  });

  it("manifests disagree: package-lock.json was not updated", () => {
    const packageLock = text("package-lock.json").replace(/3\.1\.38/g, "3.1.36");
    expect(failedIds(mainState({ packageLock: ok(packageLock) }))).toEqual(["manifests-agree"]);
  });

  it("a manifest that is not JSON fails, and no version is assumed", () => {
    const result = evaluate(mainState({ packageJson: ok("{") }));
    expect(result.ready).toBe(false);
    expect(result.version).toBeNull();
    expect(result.notes).toBeNull();
    expect(result.headline).toContain("could not be read");
  });

  it("tag exists", () => {
    const tags = ok([
      ...json<Array<{ ref: string }>>("tags.json").map((t) => t.ref.slice(10)),
      "v3.1.38",
    ]);
    const result = evaluate(mainState({ tags }));
    expect(failedIds(mainState({ tags }))).toEqual(["no-tag"]);
    expect(result.ready).toBe(false);
    expect(result.headline).toBe("Not ready: v3.1.38 at 1a6742b. Failed: No tag v3.1.38 exists");
  });

  it("a tag of an earlier version with the same start is not this version's tag", () => {
    // v3.1.3 and v3.1.31 exist in the recorded tags; 3.1.38 has none.
    expect(json<Array<{ ref: string }>>("tags.json").map((t) => t.ref)).toContain(
      "refs/tags/v3.1.3",
    );
    expect(failedIds(mainState())).toEqual([]);
  });

  it("a published release exists", () => {
    const release = { id: 1, tag_name: "v3.1.38", draft: false, html_url: "https://example/r" };
    const releases = ok([...json<[]>("releases.json"), release]);
    expect(failedIds(mainState({ releases }))).toEqual(["no-release"]);
  });

  it("a draft release for the version is not a release: it is the one to update", () => {
    const draft = { id: 2, tag_name: "v3.1.38", draft: true, html_url: "https://example/draft" };
    const result = evaluate(mainState({ releases: ok([...json<[]>("releases.json"), draft]) }));
    expect(result.ready).toBe(true);
    expect(result.checks[2].evidence).toContain("a draft exists: https://example/draft");
  });

  it("npm already has the version", () => {
    const npmVersions = ok([...json<string[]>("npm-versions.json"), "3.1.38"]);
    const result = evaluate(mainState({ npmVersions }));
    expect(failedIds(mainState({ npmVersions }))).toEqual(["not-on-npm"]);
    expect(result.checks[3].evidence).toBe("npm already has 3.1.38");
    expect(result.ready).toBe(false);
  });

  it("npm has a later version", () => {
    const npmVersions = ok([...json<string[]>("npm-versions.json"), "3.2.0"]);
    expect(failedIds(mainState({ npmVersions }))).toEqual(["not-on-npm"]);
  });

  it("npm, tag and release all exist: nothing to release, and not ready", () => {
    const release = { id: 1, tag_name: "v3.1.38", draft: false, html_url: "https://example/r" };
    const result = evaluate(
      mainState({
        npmVersions: ok([...json<string[]>("npm-versions.json"), "3.1.38"]),
        tags: ok(["v3.1.36", "v3.1.38"]),
        releases: ok([release]),
      }),
    );
    expect(result.ready).toBe(false);
    expect(result.released).toBe(true);
    expect(result.headline).toBe("Nothing to release: v3.1.38 is already published");
  });

  it("changelog entry missing", () => {
    const changelog = text("CHANGELOG.md");
    const without =
      changelog.slice(0, changelog.indexOf("## [3.1.38]")) +
      changelog.slice(changelog.indexOf("## [3.1.36]"));
    const result = evaluate(mainState({ changelog: ok(without) }));
    expect(failedIds(mainState({ changelog: ok(without) }))).toEqual(["changelog-entry"]);
    expect(result.checks[4].evidence).toBe('no "## [3.1.38]" heading; the first entry is 3.1.36');
  });

  it("a check pending", () => {
    const state = mainState({
      checkRuns: ok(checkRuns("check-runs-pending.json")),
      workflowRuns: ok(workflowRuns("workflow-runs-pending.json")),
    });
    const result = evaluate(state);
    expect(failedIds(state)).toEqual(["checks-passed"]);
    expect(result.ready).toBe(false);
    expect(result.pending.length).toBeGreaterThan(0);
    expect(result.checks[6].evidence).toMatch(/^not finished: .+ \((in_progress|queued)\)/);
  });

  it("a workflow that has not started its jobs yet is pending", () => {
    const queued = {
      id: 9,
      name: "CI/CD",
      path: ".github/workflows/ci.yml",
      status: "queued",
      conclusion: null,
    };
    const state = mainState({
      workflowRuns: ok([...workflowRuns("workflow-runs-main.json"), queued]),
    });
    expect(failedIds(state)).toEqual(["checks-passed"]);
    expect(evaluate(state).pending).toEqual(["workflow CI/CD (queued)"]);
  });

  it("a check failed (the recorded checks of a commit whose CI failed)", () => {
    const state = mainState({
      checkRuns: ok(checkRuns("check-runs-failed.json")),
      workflowRuns: ok(workflowRuns("workflow-runs-failed.json")),
    });
    const result = evaluate(state);
    expect(failedIds(state)).toEqual(["checks-passed"]);
    expect(result.ready).toBe(false);
    expect(result.pending).toEqual([]);
    expect(result.checks[6].evidence).toBe(
      "failed: Test & Build (Node 22) (failure), Test & Build (Node 24) (failure), Docker image (failure), workflow CI/CD (failure)",
    );
  });

  it("a cancelled check is a failed check", () => {
    const runs = checkRuns("check-runs-main.json").map((run) =>
      run.name === "Scorecard" ? { ...run, conclusion: "cancelled" } : run,
    );
    expect(failedIds(mainState({ checkRuns: ok(runs) }))).toEqual(["checks-passed"]);
  });

  it("a workflow that failed before any job ran is a failed check", () => {
    const broken = {
      id: 9,
      name: "CI/CD",
      path: ".github/workflows/ci.yml",
      status: "completed",
      conclusion: "startup_failure",
    };
    const state = mainState({
      workflowRuns: ok([...workflowRuns("workflow-runs-main.json"), broken]),
    });
    expect(evaluate(state).checks[6].evidence).toBe("failed: workflow CI/CD (startup_failure)");
  });

  it("a failed or pending commit status is a failed check", () => {
    const failure = mainState({ statuses: ok([{ context: "ci/external", state: "failure" }]) });
    expect(evaluate(failure).checks[6].evidence).toBe("failed: status ci/external (failure)");
    const pending = mainState({ statuses: ok([{ context: "ci/external", state: "pending" }]) });
    expect(evaluate(pending).pending).toEqual(["status ci/external (pending)"]);
  });

  it("no check at all is not a pass", () => {
    const result = evaluate(mainState({ checkRuns: ok([]), workflowRuns: ok([]) }));
    expect(result.ready).toBe(false);
    expect(result.checks[6].evidence).toBe("no check has reported on the commit yet");
    expect(result.pending).toHaveLength(1);
  });

  it("this workflow's own run, still running, is not counted", () => {
    const own = {
      id: 77,
      name: "Release preparation",
      path: OWN_WORKFLOW,
      status: "in_progress",
      conclusion: null,
    };
    const ownCheck = {
      name: "Prepare the release",
      status: "in_progress",
      conclusion: null,
      details_url: `https://github.com/${REPO}/actions/runs/77/job/1`,
    };
    const result = evaluate(
      mainState({
        checkRuns: ok([...checkRuns("check-runs-main.json"), ownCheck]),
        workflowRuns: ok([...workflowRuns("workflow-runs-main.json"), own]),
      }),
    );
    expect(result.ready).toBe(true);
    expect(result.checks[6].evidence).toContain("13 check runs completed");
    expect(result.checks[6].evidence).toContain("not counted: 1 runs of this workflow");
  });

  it("a run of the Developer, failed or still running, is not counted either", () => {
    const run = (id: number, status: string, conclusion: string | null) => ({
      id,
      name: "Developer",
      path: DEVELOPER_WORKFLOW,
      status,
      conclusion,
    });
    const job = (id: number, name: string, status: string, conclusion: string | null) => ({
      name,
      status,
      conclusion,
      details_url: `https://github.com/${REPO}/actions/runs/${id}/job/1`,
    });
    const result = evaluate(
      mainState({
        checkRuns: ok([
          ...checkRuns("check-runs-main.json"),
          job(81, "Developer publish", "completed", "failure"),
          job(82, "Developer build", "in_progress", null),
        ]),
        workflowRuns: ok([
          ...workflowRuns("workflow-runs-main.json"),
          run(81, "completed", "failure"),
          run(82, "in_progress", null),
        ]),
      }),
    );
    expect(result.ready).toBe(true);
    expect(result.pending).toEqual([]);
    expect(result.checks[6].evidence).toContain("13 check runs completed");
    expect(result.checks[6].evidence).toContain(
      "not counted: 2 runs of the Developer, which are about an issue",
    );
  });

  it("a failed run of any other workflow still counts", () => {
    const other = {
      id: 83,
      name: "Scorecard",
      path: ".github/workflows/scorecard.yml",
      status: "completed",
      conclusion: "failure",
    };
    const result = evaluate(
      mainState({ workflowRuns: ok([...workflowRuns("workflow-runs-main.json"), other]) }),
    );
    expect(result.ready).toBe(false);
    expect(result.checks[6].evidence).toContain("workflow Scorecard (failure)");
  });

  it("head moved", () => {
    const state = mainState({ branchHead: ok(OTHER) });
    const result = evaluate(state);
    expect(failedIds(state)).toEqual(["head-of-main"]);
    expect(result.ready).toBe(false);
    expect(result.checks[7].evidence).toBe(`main has moved to ${OTHER}; examined ${MAIN}`);
  });

  it("a source that could not be read fails its check with the reason", () => {
    const unreadable = { ok: false as const, error: "npm view ai-aero-tools versions: ETIMEDOUT" };
    const state = mainState({
      npmVersions: unreadable,
      checkRuns: { ok: false, error: "HTTP 502" },
    });
    const result = evaluate(state);
    expect(failedIds(state)).toEqual(["not-on-npm", "checks-passed"]);
    expect(result.checks[3].evidence).toContain("ETIMEDOUT");
    expect(result.notes).toBeNull();
    expect(result.ready).toBe(false);
  });

  it("release.yml without the tag trigger fails", () => {
    const releaseWorkflow = ok(RELEASE_YML.replace('tags: ["v*"]', 'tags: ["release-*"]'));
    expect(failedIds(mainState({ releaseWorkflow }))).toEqual(["release-workflow"]);
  });
});

describe("release notes", () => {
  const changelog = text("CHANGELOG.md");
  const from = (version: string): number => changelog.indexOf(`## [${version}]`);

  it("a skipped version number is not an error: 3.1.37 was never merged", () => {
    const result = evaluate(mainState());
    expect(
      parseChangelog(changelog)
        .map((entry) => entry.version)
        .slice(0, 3),
    ).toEqual(["3.1.38", "3.1.36", "3.1.35"]);
    expect(json<string[]>("npm-versions.json")).not.toContain("3.1.37");
    expect(result.ready).toBe(true);
    const entries = String(result.notes).split("\n---\n")[0];
    // Unchanged: the text of the file from this entry's heading to the next one's.
    expect(`${entries}\n`).toBe(changelog.slice(from("3.1.38"), from("3.1.36")));
  });

  it("notes contain exactly the changelog entries since the last published version", () => {
    // As if 3.1.36 had not been published: npm's latest is 3.1.31, and 3.1.32 to 3.1.35 never were.
    const npmVersions = ok(json<string[]>("npm-versions.json").filter((v) => v !== "3.1.36"));
    const result = evaluate(mainState({ npmVersions }));
    expect(result.lastPublished).toBe("3.1.31");
    const [entries, block] = String(result.notes).split("\n---\n");
    expect(`${entries}\n`).toBe(changelog.slice(from("3.1.38"), from("3.1.31")));
    expect(entries.match(/^## \[.+$/gm)).toEqual([
      "## [3.1.38] - 2027-01-01",
      "## [3.1.36] - 2026-12-30",
      "## [3.1.35] - 2026-12-30",
      "## [3.1.34] - 2026-12-30",
      "## [3.1.33] - 2026-12-30",
      "## [3.1.32] - 2026-12-30",
    ]);
    expect(block.match(/^## \[/m)).toBeNull();
  });

  it("an entry above the version, or one that is not a version, is not in the notes", () => {
    const ahead = changelog.replace(
      "## [3.1.38]",
      "## [Unreleased]\n\n- Not yet.\n\n## [3.2.0] - 2027-02-01\n\n- Later.\n\n## [3.1.38]",
    );
    const result = evaluate(mainState({ changelog: ok(ahead) }));
    expect(result.ready).toBe(true);
    const entries = String(result.notes).split("\n---\n")[0];
    expect(`${entries}\n`).toBe(changelog.slice(from("3.1.38"), from("3.1.36")));
  });

  it("the block after the entries lists each check's evidence and what publishing does", () => {
    const result = evaluate(mainState());
    const block = String(result.notes).split("\n---\n")[1];
    for (const check of result.checks)
      expect(block).toContain(`- Passed: **${check.name}**. ${check.evidence}`);
    expect(block).toContain(`It creates the tag \`v3.1.38\` on commit \`${MAIN}\`.`);
    expect(block).toContain(
      '`.github/workflows/release.yml` runs on a pushed tag (`on: push: tags: ["v*"]`)',
    );
    expect(block).toContain(
      "It publishes `ai-aero-tools@3.1.38` to npm with provenance (`npm publish --provenance --access public`).",
    );
  });

  it("every line of the notes is a changelog line or is built from facts that were read", () => {
    const result = evaluate(mainState());
    const changelogLines = new Set(changelog.split("\n"));
    const facts = [
      ...result.checks.map((check) => check.evidence),
      MAIN,
      "v3.1.38",
      'tags: ["v*"]',
      "Publish to npmjs",
      "npm publish --provenance --access public",
    ];
    const other = String(result.notes)
      .split("\n")
      .filter((line) => !changelogLines.has(line) && !facts.some((fact) => line.includes(fact)));
    expect(other).toEqual(["---", "## Release checks", "## What publishing this release does"]);
  });
});

describe("release.yml, as it is in the repository", () => {
  it("still says what the notes quote from it", () => {
    expect(readReleaseWorkflow(RELEASE_YML)).toEqual({
      tagTrigger: '["v*"]',
      publishCommands: [
        "npm publish --provenance --access public --tag next",
        "npm publish --provenance --access public",
      ],
      jobNames: [
        "Tag matches the versions",
        "CI",
        "Publish to npmjs",
        "Publish the image to GHCR",
        "Publish to the MCP Registry",
      ],
    });
  });
});

describe("compareVersions", () => {
  it("orders by number, not by text, and puts a prerelease before its release", () => {
    expect(compareVersions("3.1.38", "3.1.4")).toBeGreaterThan(0);
    expect(compareVersions("3.1.9", "3.1.11")).toBeLessThan(0);
    expect(compareVersions("3.2.0", "3.1.99")).toBeGreaterThan(0);
    expect(compareVersions("3.0.0-rc.1", "3.0.0")).toBeLessThan(0);
    expect(compareVersions("3.0.0-rc.2", "3.0.0-rc.10")).toBeLessThan(0);
    expect(compareVersions("3.1.38", "3.1.38")).toBe(0);
    expect(() => compareVersions("3.1", "3.1.0")).toThrow("not a version");
  });
});
