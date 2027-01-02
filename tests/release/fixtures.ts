// The state of orad86/ai-aero-tools on 2027-01-01, as the release scripts read it: main at 1a6742b
// with version 3.1.38, npm and the tags at 3.1.36. The files in tests/fixtures/release are real
// answers of the GitHub API and of "npm view", cut down to the fields the scripts read:
//   check-runs-main.json, workflow-runs-main.json, status-main.json   the checks of main's head
//   check-runs-failed.json, workflow-runs-failed.json                 a commit whose CI failed (db1b598)
//   check-runs-pending.json, workflow-runs-pending.json               a commit whose checks were running (bf46333)
//   tags.json, releases.json, branch-main.json, npm-versions.json
//   package.json, server.json, CHANGELOG.md (down to 3.1.31), package-lock.json (its version fields)
//   compare-main.json                    v3.1.36...1a6742b: the 12 files changed since the last published version
// And for the check of what ships, recorded on 2027-01-02 with main at cedb273 (3.1.41, npm at 3.1.40):
//   compare-agents-only.json             v3.1.40...cedb273: 24 files, none of which ships
//   v3.1.40/, v3.1.41/                   the three manifests at that tag and at cedb273
//   compare-over-limit.json              v3.0.0...cedb273: 406 files changed, of which GitHub lists 300

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { GitHub } from "../../scripts/release/github";
import type { Readers } from "../../scripts/release/prepare";

export const REPO = "orad86/ai-aero-tools";
export const MAIN = "1a6742b6e086084087f1e2bb452f55f716de4463";
export const OTHER = "db1b59894ca688d3bf944ee643bc34293545cec8";
/** The commit of the tag v3.1.36, the last published version on 2027-01-01. */
export const PUBLISHED = "9c8c1aa50b9bfbd8212e3bb897155662d82d5d00";
/** The comparison of main's head with the last published version. */
export const COMPARE = `repos/${REPO}/compare/v3.1.36...${MAIN}?per_page=1`;

const FIXTURES = resolve(__dirname, "../fixtures/release");

export function text(name: string): string {
  return readFileSync(resolve(FIXTURES, name), "utf8");
}

export function json<T = unknown>(name: string): T {
  return JSON.parse(text(name)) as T;
}

/** release.yml as it is in the repository: the scripts' reading of it is tested against the real file. */
export const RELEASE_YML = readFileSync(
  resolve(__dirname, "../../.github/workflows/release.yml"),
  "utf8",
);

export interface Sent {
  method: string;
  path: string;
  body: Record<string, unknown>;
}

export type Routes = Record<string, unknown>;

/** What GitHub answered for main's head on 2027-01-01, by request path. */
export function mainRoutes(): Routes {
  const at = `?ref=${MAIN}`;
  // The three manifests at v3.1.36 are main's with the other version: "git diff v3.1.36 1a6742b"
  // shows no other line of them changed.
  const published = (name: string): string => text(name).replace(/3\.1\.38/g, "3.1.36");
  return {
    [COMPARE]: json("compare-main.json"),
    [`repos/${REPO}/contents/package.json?ref=${PUBLISHED}`]: published("package.json"),
    [`repos/${REPO}/contents/package-lock.json?ref=${PUBLISHED}`]: published("package-lock.json"),
    [`repos/${REPO}/contents/server.json?ref=${PUBLISHED}`]: published("server.json"),
    [`repos/${REPO}/contents/package.json${at}`]: text("package.json"),
    [`repos/${REPO}/contents/package-lock.json${at}`]: text("package-lock.json"),
    [`repos/${REPO}/contents/server.json${at}`]: text("server.json"),
    [`repos/${REPO}/contents/CHANGELOG.md${at}`]: text("CHANGELOG.md"),
    [`repos/${REPO}/contents/.github/workflows/release.yml${at}`]: RELEASE_YML,
    [`repos/${REPO}/branches/main`]: json("branch-main.json"),
    [`repos/${REPO}/commits/${MAIN}/check-runs?per_page=100`]: [json("check-runs-main.json")],
    [`repos/${REPO}/actions/runs?head_sha=${MAIN}&per_page=100`]: [json("workflow-runs-main.json")],
    [`repos/${REPO}/commits/${MAIN}/status?per_page=100`]: [json("status-main.json")],
    [`repos/${REPO}/git/matching-refs/tags/v?per_page=100`]: [json("tags.json")],
    [`repos/${REPO}/releases?per_page=100`]: [json("releases.json")],
  };
}

/**
 * A GitHub that answers from `routes` and records what is sent. A path with no route fails, as a
 * request GitHub refuses would. `onSend` gives the answer of a POST or PATCH.
 */
export function fakeGitHub(
  routes: Routes,
  sent: Sent[] = [],
  onSend: (request: Sent) => unknown = () => ({}),
): GitHub {
  const answer = (path: string): unknown => {
    if (!(path in routes)) throw new Error(`gh api ${path}: Not Found (HTTP 404)`);
    const value = routes[path];
    if (value instanceof Error) throw value;
    return value;
  };
  return {
    get: answer,
    getPages: (path) => answer(path) as unknown[],
    getText: (path) => answer(path) as string,
    send: (method, path, body) => {
      const request = { method, path, body: body as Record<string, unknown> };
      sent.push(request);
      return onSend(request);
    },
  };
}

export function readers(
  routes: Routes = mainRoutes(),
  npm: string[] | Error = json<string[]>("npm-versions.json"),
): Readers {
  return {
    github: fakeGitHub(routes),
    npmVersions: () => {
      if (npm instanceof Error) throw npm;
      return npm;
    },
  };
}
