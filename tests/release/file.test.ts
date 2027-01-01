import type { ConfirmDeps } from "../../scripts/release/confirm";
import { confirm } from "../../scripts/release/confirm";
import type { Result } from "../../scripts/release/evaluate";
import { evaluate } from "../../scripts/release/evaluate";
import { fileRelease, issueTitle, renderIssue } from "../../scripts/release/file";
import { collect } from "../../scripts/release/prepare";
import type { Routes, Sent } from "./fixtures";
import { fakeGitHub, json, MAIN, mainRoutes, OTHER, readers, REPO } from "./fixtures";

const RELEASES = `repos/${REPO}/releases?per_page=100`;
const ISSUES = `repos/${REPO}/issues?labels=release&state=open&per_page=100`;
const DRAFT_URL = `https://github.com/${REPO}/releases/tag/untagged-0a1b2c`;

function ready(): Result {
  return evaluate(collect(readers(), REPO, "main", MAIN));
}

/** GitHub with the recorded releases, the given open "release" issues, and no tag but the recorded ones. */
function github(sent: Sent[], change: Routes = {}) {
  const routes: Routes = {
    [RELEASES]: [json("releases.json")],
    [ISSUES]: [[]],
    ...change,
  };
  return fakeGitHub(routes, sent, ({ method, path }) => {
    if (path.includes("/releases")) return { id: 501, html_url: DRAFT_URL };
    if (path.endsWith("/issues") && method === "POST")
      return { number: 130, html_url: `https://github.com/${REPO}/issues/130` };
    return {
      number: Number(path.split("/").pop()),
      html_url: `https://github.com/${REPO}/${path.slice(-10)}`,
    };
  });
}

describe("fileRelease", () => {
  it("creates one draft release on the exact commit and one issue for the owner", () => {
    const sent: Sent[] = [];
    const result = ready();
    const filed = fileRelease(github(sent), result, "orad86");
    expect(sent.map((request) => `${request.method} ${request.path}`)).toEqual([
      `POST repos/${REPO}/releases`,
      `POST repos/${REPO}/issues`,
    ]);
    expect(sent[0].body).toEqual({
      tag_name: "v3.1.38",
      target_commitish: MAIN,
      name: "3.1.38",
      body: result.notes,
      draft: true,
      prerelease: false,
    });
    expect(sent[1].body).toMatchObject({
      title: "Release v3.1.38 is ready to publish",
      labels: ["release"],
      assignees: ["orad86"],
    });
    const body = String(sent[1].body.body);
    expect(body).toContain(`1. Open the draft: ${DRAFT_URL}`);
    expect(body).toContain("3. Press **Publish release**.");
    expect(body).toContain(`git tag v3.1.38 ${MAIN} && git push origin v3.1.38`);
    expect(filed.draftUrl).toBe(DRAFT_URL);
    expect(filed.actions).toHaveLength(2);
  });

  it("updates the draft and the issue that exist instead of making second ones", () => {
    const sent: Sent[] = [];
    const draft = { id: 77, tag_name: "v3.1.38", draft: true, html_url: DRAFT_URL };
    const issue = { number: 125, title: issueTitle("3.1.38"), html_url: "https://example/125" };
    fileRelease(
      github(sent, {
        [RELEASES]: [[draft, ...json<[]>("releases.json")]],
        [ISSUES]: [[issue]],
      }),
      ready(),
      "orad86",
    );
    expect(sent.map((request) => `${request.method} ${request.path}`)).toEqual([
      `PATCH repos/${REPO}/releases/77`,
      `PATCH repos/${REPO}/issues/125`,
    ]);
    expect(sent[0].body).toMatchObject({ draft: true, target_commitish: MAIN });
    expect(Object.keys(sent[1].body)).toEqual(["body"]);
  });

  it("never publishes: everything it sends to the releases keeps draft true, and no tag is made", () => {
    const sent: Sent[] = [];
    fileRelease(github(sent), ready(), "orad86");
    const draft = { id: 77, tag_name: "v3.1.38", draft: true, html_url: DRAFT_URL };
    fileRelease(github(sent, { [RELEASES]: [[draft]] }), ready(), "orad86");
    const toReleases = sent.filter((request) => request.path.includes("/releases"));
    expect(toReleases).toHaveLength(2);
    expect(toReleases.every((request) => request.body.draft === true)).toBe(true);
    expect(sent.some((request) => request.path.includes("/git/"))).toBe(false);
  });

  it("files nothing when the result is not ready", () => {
    const sent: Sent[] = [];
    const state = collect(readers(), REPO, "main", MAIN);
    const notReady = evaluate({ ...state, branchHead: { ok: true, value: OTHER } });
    expect(() => fileRelease(github(sent), notReady, "orad86")).toThrow("not ready");
    expect(sent).toEqual([]);
  });

  it("files nothing when a published release with the tag appeared meanwhile", () => {
    const sent: Sent[] = [];
    const published = { id: 9, tag_name: "v3.1.38", draft: false, html_url: "https://example/r" };
    expect(() =>
      fileRelease(github(sent, { [RELEASES]: [[published]] }), ready(), "orad86"),
    ).toThrow("a published release v3.1.38 exists");
    expect(sent).toEqual([]);
  });

  it("closes the issue of an earlier version that was never published, and says why", () => {
    const sent: Sent[] = [];
    const old = { number: 120, title: issueTitle("3.1.37"), html_url: "https://example/120" };
    const unrelated = {
      number: 121,
      title: "Release process question",
      html_url: "https://example/121",
    };
    const pull = { number: 122, title: issueTitle("3.1.30"), html_url: "x", pull_request: {} };
    const filed = fileRelease(
      github(sent, {
        [ISSUES]: [[old, unrelated, pull]],
        [`repos/${REPO}/git/matching-refs/tags/v3.1.37`]: [],
      }),
      ready(),
      "orad86",
    );
    expect(sent.slice(2).map((request) => `${request.method} ${request.path}`)).toEqual([
      `POST repos/${REPO}/issues/120/comments`,
      `PATCH repos/${REPO}/issues/120`,
    ]);
    expect(String(sent[2].body.body)).toContain("Replaced by #130");
    expect(sent[3].body).toEqual({ state: "closed", state_reason: "not_planned" });
    expect(filed.actions[2]).toContain("Closed #120");
  });

  it("leaves the issue of an earlier version open when its tag exists: it is being published", () => {
    const sent: Sent[] = [];
    const old = { number: 120, title: issueTitle("3.1.36"), html_url: "https://example/120" };
    const filed = fileRelease(
      github(sent, {
        [ISSUES]: [[old]],
        [`repos/${REPO}/git/matching-refs/tags/v3.1.36`]: [{ ref: "refs/tags/v3.1.36" }],
      }),
      ready(),
      "orad86",
    );
    expect(sent).toHaveLength(2);
    expect(filed.actions[2]).toBe("Left #120 open: the tag v3.1.36 exists");
  });
});

describe("renderIssue", () => {
  it("lists every check with its evidence", () => {
    const result = ready();
    const body = renderIssue(result, DRAFT_URL);
    for (const check of result.checks)
      expect(body).toContain(`**${check.name}**. ${check.evidence}`);
  });
});

describe("confirm (after the Release workflow finishes)", () => {
  const issue = { number: 125, title: issueTitle("3.1.38"), html_url: "https://example/125" };
  const input = { repo: REPO, packageName: "ai-aero-tools", tag: "v3.1.38", runId: 4242 };
  const JOBS = `repos/${REPO}/actions/runs/4242/jobs?per_page=100`;
  const published = [...json<string[]>("npm-versions.json"), "3.1.38"];

  function deps(
    sent: Sent[],
    npm: string[] | Error,
    routes: Routes = {},
  ): ConfirmDeps & { slept: number[] } {
    const slept: number[] = [];
    return {
      github: fakeGitHub({ [ISSUES]: [[issue]], ...routes }, sent),
      npmVersions: () => {
        if (npm instanceof Error) throw npm;
        return npm;
      },
      attempts: 3,
      sleep: (milliseconds) => slept.push(milliseconds),
      slept,
    };
  }

  it("npm has the version after a successful run: comments and closes the issue", () => {
    const sent: Sent[] = [];
    const result = confirm({ ...input, conclusion: "success" }, deps(sent, published));
    expect(result).toMatchObject({ published: true, issue: 125, closed: true });
    expect(sent.map((request) => `${request.method} ${request.path}`)).toEqual([
      `POST repos/${REPO}/issues/125/comments`,
      `PATCH repos/${REPO}/issues/125`,
    ]);
    expect(String(sent[0].body.body)).toContain("Published: npm has `ai-aero-tools@3.1.38`");
    expect(String(sent[0].body.body)).toContain(`https://github.com/${REPO}/actions/runs/4242`);
    expect(sent[1].body).toEqual({ state: "closed", state_reason: "completed" });
  });

  it("the run failed: the issue stays open with the failed jobs and the link to the run", () => {
    const sent: Sent[] = [];
    const jobs = [
      { name: "Tag matches the versions", conclusion: "success", html_url: "https://example/j1" },
      { name: "Publish to npmjs", conclusion: "failure", html_url: "https://example/j2" },
      {
        name: "Publish to the MCP Registry",
        conclusion: "skipped",
        html_url: "https://example/j3",
      },
    ];
    const all = deps(sent, json<string[]>("npm-versions.json"), { [JOBS]: [{ jobs }] });
    const result = confirm({ ...input, conclusion: "failure" }, all);
    expect(result).toMatchObject({ published: false, issue: 125, closed: false });
    expect(sent.map((request) => `${request.method} ${request.path}`)).toEqual([
      `POST repos/${REPO}/issues/125/comments`,
    ]);
    const comment = String(sent[0].body.body);
    expect(comment).toContain("The Release run concluded `failure`");
    expect(comment).toContain(`https://github.com/${REPO}/actions/runs/4242`);
    expect(comment).toContain("[Publish to npmjs](https://example/j2) (failure)");
    expect(comment).not.toContain("Tag matches the versions");
    expect(comment).toContain("npm does not list 3.1.38 (it lists 18 versions)");
    expect(all.slept).toEqual([]);
  });

  it("the run succeeded but npm does not list the version: tries again, then leaves the issue open", () => {
    const sent: Sent[] = [];
    const all = deps(sent, json<string[]>("npm-versions.json"));
    const result = confirm({ ...input, conclusion: "success" }, all);
    expect(all.slept).toEqual([20_000, 20_000]);
    expect(result).toMatchObject({ published: false, closed: false });
    expect(sent).toHaveLength(1);
    expect(String(sent[0].body.body)).toContain("Not confirmed");
  });

  it("npm cannot be read: not confirmed, with the reason", () => {
    const sent: Sent[] = [];
    const result = confirm(
      { ...input, conclusion: "success" },
      deps(sent, new Error("npm view: ETIMEDOUT")),
    );
    expect(result.published).toBe(false);
    expect(result.comment).toContain("npm could not be read: npm view: ETIMEDOUT");
  });

  it("the run failed although npm has the version (a later job failed): the issue stays open", () => {
    const sent: Sent[] = [];
    const jobs = [
      { name: "Publish the image to GHCR", conclusion: "failure", html_url: "https://example/j" },
    ];
    const result = confirm(
      { ...input, conclusion: "failure" },
      deps(sent, published, { [JOBS]: [{ jobs }] }),
    );
    expect(result).toMatchObject({ published: false, closed: false });
    expect(result.comment).toContain("npm: has `ai-aero-tools@3.1.38`");
  });

  it("without an open release issue it writes nothing on GitHub", () => {
    const sent: Sent[] = [];
    const result = confirm(
      { ...input, conclusion: "success" },
      deps(sent, published, { [ISSUES]: [[]] }),
    );
    expect(result).toMatchObject({ published: true, issue: null, closed: false });
    expect(sent).toEqual([]);
  });

  it("refuses a tag that is not a version", () => {
    const sent: Sent[] = [];
    expect(() =>
      confirm({ ...input, tag: "main", conclusion: "success" }, deps(sent, published)),
    ).toThrow("not a release tag: main");
    expect(() =>
      confirm({ ...input, tag: "3.1.38", conclusion: "success" }, deps(sent, published)),
    ).toThrow("not a release tag");
    expect(sent).toEqual([]);
  });
});
