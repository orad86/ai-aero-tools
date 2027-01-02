// Decides whether the version on main is ready to release, from facts already read (RepoState).
// Pure: it reads nothing itself, so every rule is tested in tests/release/evaluate.test.ts.
// The facts are read by scripts/release/prepare.ts.

import type { Changes } from "./ships";
import { checkShips, SHIPS_CHECK } from "./ships";

/** A fact that was read, or the reason it could not be. A fact that could not be read fails its check. */
export type Source<T> = { ok: true; value: T } | { ok: false; error: string };

/** One check run of a commit (GET /repos/{repo}/commits/{sha}/check-runs). */
export interface CheckRun {
  name: string;
  status: string;
  conclusion: string | null;
  details_url: string | null;
}

/** One workflow run of a commit (GET /repos/{repo}/actions/runs?head_sha={sha}). */
export interface WorkflowRun {
  id: number;
  name: string;
  path: string;
  status: string;
  conclusion: string | null;
}

/** One commit status (GET /repos/{repo}/commits/{sha}/status). */
export interface CommitStatus {
  context: string;
  state: string;
}

/** One release (GET /repos/{repo}/releases). Drafts are listed only for a token that may push. */
export interface ReleaseRef {
  id: number;
  tag_name: string;
  draft: boolean;
  html_url: string;
}

export interface RepoState {
  /** owner/name */
  repo: string;
  /** The commit examined: every file below is read at this commit. */
  commit: string;
  branch: string;
  packageJson: Source<string>;
  packageLock: Source<string>;
  serverJson: Source<string>;
  changelog: Source<string>;
  releaseWorkflow: Source<string>;
  /** The commit the branch points to now. */
  branchHead: Source<string>;
  /** Names of the tags that start with "v". */
  tags: Source<string[]>;
  releases: Source<ReleaseRef[]>;
  /** Every version npm has of the package. */
  npmVersions: Source<string[]>;
  /** The files that differ between the last published version and the commit. */
  changes: Source<Changes>;
  checkRuns: Source<CheckRun[]>;
  workflowRuns: Source<WorkflowRun[]>;
  statuses: Source<CommitStatus[]>;
}

export interface Check {
  id: string;
  name: string;
  pass: boolean;
  evidence: string;
}

export interface Result {
  repo: string;
  commit: string;
  branch: string;
  packageName: string | null;
  version: string | null;
  tag: string | null;
  /** The highest version npm has, or null when npm could not be read or has none. */
  lastPublished: string | null;
  checks: Check[];
  ready: boolean;
  /** True when the version is already on npm with its tag and release: nothing to do. */
  released: boolean;
  /** Checks of the commit that have not finished. Waiting can change only these. */
  pending: string[];
  headline: string;
  /** The release notes, or null when the changelog, the version or npm could not be read. */
  notes: string | null;
}

/** The workflow this script runs in. Its own runs are not evidence about the commit. */
export const OWN_WORKFLOW = ".github/workflows/release-prepare.yml";
/**
 * The Developer's workflow. A run of it on main is about an issue, not about the commit: it can
 * take an hour, and it fails when it ends without a pull request. Neither says anything of main.
 */
export const DEVELOPER_WORKFLOW = ".github/workflows/developer.yml";
export const RELEASE_WORKFLOW = ".github/workflows/release.yml";

/** Conclusions GitHub itself accepts for a required check: passed, skipped or neutral. */
const PASSING = new Set(["success", "skipped", "neutral"]);

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

export function isVersion(text: string): boolean {
  return VERSION.test(text);
}

function comparePrerelease(a: string | undefined, b: string | undefined): number {
  if (a === b) return 0;
  if (a === undefined) return 1; // 3.0.0 is later than 3.0.0-rc.1
  if (b === undefined) return -1;
  const left = a.split(".");
  const right = b.split(".");
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const l = left[index];
    const r = right[index];
    if (l === undefined) return -1;
    if (r === undefined) return 1;
    if (l === r) continue;
    const bothNumbers = /^\d+$/.test(l) && /^\d+$/.test(r);
    if (bothNumbers) return Number(l) < Number(r) ? -1 : 1;
    return l < r ? -1 : 1;
  }
  return 0;
}

/** Semantic Versioning order: negative when a is earlier than b. Both must pass isVersion. */
export function compareVersions(a: string, b: string): number {
  const left = VERSION.exec(a);
  const right = VERSION.exec(b);
  if (!left || !right) throw new Error(`not a version: ${!left ? a : b}`);
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(left[index]) - Number(right[index]);
    if (difference !== 0) return difference;
  }
  return comparePrerelease(left[4], right[4]);
}

export interface ChangelogEntry {
  version: string;
  /** The entry as written, from its "## [x.y.z]" line to the line before the next entry. */
  text: string;
}

/** The entries of CHANGELOG.md, in the order of the file. */
export function parseChangelog(changelog: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = [];
  let current: { version: string; lines: string[] } | null = null;
  const close = (): void => {
    if (current)
      entries.push({ version: current.version, text: current.lines.join("\n").trimEnd() });
  };
  for (const line of changelog.split("\n")) {
    const heading = /^## \[([^\]]+)\]/.exec(line);
    if (heading) {
      close();
      current = { version: heading[1], lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  close();
  return entries;
}

/** The entries later than `after` (all of them when null) up to and including `upTo`, in file order. */
export function entriesSince(
  entries: ChangelogEntry[],
  after: string | null,
  upTo: string,
): ChangelogEntry[] {
  return entries.filter(
    (entry) =>
      isVersion(entry.version) &&
      compareVersions(entry.version, upTo) <= 0 &&
      (after === null || compareVersions(entry.version, after) > 0),
  );
}

function failed(id: string, name: string, evidence: string): Check {
  return { id, name, pass: false, evidence };
}

function parseJson(source: Source<string>, file: string): Source<Record<string, unknown>> {
  if (!source.ok) return { ok: false, error: `${file} could not be read: ${source.error}` };
  try {
    const value: unknown = JSON.parse(source.value);
    if (typeof value !== "object" || value === null)
      return { ok: false, error: `${file} is not an object` };
    return { ok: true, value: value as Record<string, unknown> };
  } catch (error) {
    return { ok: false, error: `${file} is not JSON: ${(error as Error).message}` };
  }
}

function field(object: unknown, key: string): unknown {
  return typeof object === "object" && object !== null
    ? (object as Record<string, unknown>)[key]
    : undefined;
}

/** Every place the three manifests state the version, as "where" and "what it says". */
function manifestVersions(state: RepoState): Source<Array<[string, string]>> {
  const pkg = parseJson(state.packageJson, "package.json");
  const lock = parseJson(state.packageLock, "package-lock.json");
  const server = parseJson(state.serverJson, "server.json");
  if (!pkg.ok) return pkg;
  if (!lock.ok) return lock;
  if (!server.ok) return server;
  const found: Array<[string, string]> = [
    ["package.json", String(pkg.value.version)],
    ["package-lock.json", String(lock.value.version)],
    ["package-lock.json root package", String(field(field(lock.value.packages, ""), "version"))],
    ["server.json", String(server.value.version)],
  ];
  const packages = Array.isArray(server.value.packages) ? server.value.packages : [];
  for (const entry of packages) {
    const type = String(field(entry, "registryType"));
    const identifier = String(field(entry, "identifier"));
    const version = field(entry, "version");
    if (version !== undefined) found.push([`server.json ${type} package`, String(version)]);
    else if (type === "oci")
      found.push([
        "server.json image tag",
        identifier.includes(":") ? identifier.slice(identifier.lastIndexOf(":") + 1) : "none",
      ]);
  }
  return { ok: true, value: found };
}

function checkManifests(state: RepoState): { check: Check; version: string | null } {
  const id = "manifests-agree";
  const name = "package.json, package-lock.json and server.json agree on the version";
  const versions = manifestVersions(state);
  if (!versions.ok) return { check: failed(id, name, versions.error), version: null };
  const evidence = versions.value.map(([where, what]) => `${where} ${what}`).join("; ");
  const first = versions.value[0][1];
  if (!isVersion(first))
    return { check: failed(id, name, `not a version: ${evidence}`), version: null };
  const pass = versions.value.every(([, what]) => what === first);
  return { check: { id, name, pass, evidence }, version: first };
}

function checkTag(state: RepoState, tag: string): Check {
  const id = "no-tag";
  const name = `No tag ${tag} exists`;
  if (!state.tags.ok) return failed(id, name, `the tags could not be read: ${state.tags.error}`);
  const pass = !state.tags.value.includes(tag);
  const count = state.tags.value.length;
  return {
    id,
    name,
    pass,
    evidence: pass ? `not among the ${count} tags that start with "v"` : `the tag ${tag} exists`,
  };
}

function checkRelease(state: RepoState, tag: string): Check {
  const id = "no-release";
  const name = `No GitHub release ${tag} exists`;
  if (!state.releases.ok)
    return failed(id, name, `the releases could not be read: ${state.releases.error}`);
  const published = state.releases.value.find((r) => r.tag_name === tag && !r.draft);
  if (published) return failed(id, name, `published: ${published.html_url}`);
  const draft = state.releases.value.find((r) => r.tag_name === tag && r.draft);
  const count = state.releases.value.length;
  return {
    id,
    name,
    pass: true,
    evidence: draft
      ? `no published release among ${count}; a draft exists: ${draft.html_url}`
      : `not among the ${count} releases`,
  };
}

function highest(versions: string[]): string | null {
  const valid = versions.filter(isVersion);
  return valid.reduce<string | null>(
    (top, version) => (top === null || compareVersions(version, top) > 0 ? version : top),
    null,
  );
}

/**
 * The tag of the last published version: the latest version on npm, which must have its tag.
 * Throws when npm has no version or the tag is missing: there is then nothing to compare with.
 */
export function publishedTag(npmVersions: string[], tags: string[]): string {
  const latest = highest(npmVersions);
  if (latest === null) throw new Error("npm has no version of the package");
  if (!tags.includes(`v${latest}`))
    throw new Error(`npm's latest version is ${latest} and the tag v${latest} does not exist`);
  return `v${latest}`;
}

function checkNpm(state: RepoState, packageName: string, version: string): Check {
  const id = "not-on-npm";
  const name = `npm does not have ${packageName}@${version}`;
  if (!state.npmVersions.ok)
    return failed(id, name, `npm could not be read: ${state.npmVersions.error}`);
  const versions = state.npmVersions.value;
  if (versions.includes(version)) return failed(id, name, `npm already has ${version}`);
  const top = highest(versions);
  if (top !== null && compareVersions(top, version) > 0)
    return failed(id, name, `npm has a later version, ${top}`);
  return {
    id,
    name,
    pass: true,
    evidence:
      top === null
        ? "npm has no version of the package"
        : `the latest of the ${versions.length} versions on npm is ${top}`,
  };
}

function checkChangelog(entries: Source<ChangelogEntry[]>, version: string): Check {
  const id = "changelog-entry";
  const name = `CHANGELOG.md has an entry for ${version}`;
  if (!entries.ok) return failed(id, name, `CHANGELOG.md could not be read: ${entries.error}`);
  const entry = entries.value.find((candidate) => candidate.version === version);
  if (!entry) {
    const first = entries.value.length > 0 ? entries.value[0].version : "none";
    return failed(id, name, `no "## [${version}]" heading; the first entry is ${first}`);
  }
  return { id, name, pass: true, evidence: `"${entry.text.split("\n")[0]}"` };
}

/** What release.yml says it does, quoted from the file. */
export interface ReleaseWorkflowFacts {
  tagTrigger: string | null;
  /** Every "npm publish" line that has --provenance. */
  publishCommands: string[];
  jobNames: string[];
}

export function readReleaseWorkflow(text: string): ReleaseWorkflowFacts {
  const trigger = /^on:\n {2}push:\n {4}tags: *(\[[^\]\n]*\])/m.exec(text);
  const publishCommands = (text.match(/^\s*npm publish [^\n]*--provenance[^\n]*$/gm) ?? []).map(
    (line) => line.trim(),
  );
  const jobs = text.slice(Math.max(0, text.search(/^jobs:/m)));
  const jobNames: string[] = [];
  const pattern = /^ {2}[\w-]+:\n {4}name: *(.+)$/gm;
  for (let match = pattern.exec(jobs); match; match = pattern.exec(jobs))
    jobNames.push(match[1].trim());
  return {
    tagTrigger: trigger ? trigger[1] : null,
    publishCommands,
    jobNames,
  };
}

function checkReleaseWorkflow(facts: Source<ReleaseWorkflowFacts>): Check {
  const id = "release-workflow";
  const name = "release.yml publishes to npm when a tag v* is pushed";
  if (!facts.ok) return failed(id, name, `${RELEASE_WORKFLOW} could not be read: ${facts.error}`);
  const { tagTrigger, publishCommands } = facts.value;
  const onVTags = tagTrigger !== null && /["']v\*["']/.test(tagTrigger);
  if (!onVTags)
    return failed(id, name, `no "on: push: tags" with "v*" (found: ${tagTrigger ?? "none"})`);
  if (publishCommands.length === 0) return failed(id, name, 'no "npm publish" with --provenance');
  return {
    id,
    name,
    pass: true,
    evidence: `on: push: tags: ${tagTrigger}; runs ${publishCommands.map((c) => `"${c}"`).join(" or ")}`,
  };
}

function runIdOf(checkRun: CheckRun): number | null {
  const match = /\/actions\/runs\/(\d+)/.exec(checkRun.details_url ?? "");
  return match ? Number(match[1]) : null;
}

function tally(names: string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return Array.from(counts.entries())
    .map(([name, count]) => (count > 1 ? `${name} (${count})` : name))
    .join(", ");
}

interface CommitChecks {
  check: Check;
  pending: string[];
}

function checkCommitChecks(state: RepoState): CommitChecks {
  const id = "checks-passed";
  const name = "Every check on the commit has completed successfully";
  const none = (evidence: string): CommitChecks => ({
    check: failed(id, name, evidence),
    pending: [],
  });
  if (!state.checkRuns.ok)
    return none(`the check runs could not be read: ${state.checkRuns.error}`);
  if (!state.workflowRuns.ok)
    return none(`the workflow runs could not be read: ${state.workflowRuns.error}`);
  if (!state.statuses.ok) return none(`the statuses could not be read: ${state.statuses.error}`);

  const runsOf = (path: string): Set<number> =>
    new Set(state.workflowRuns.value.filter((run) => run.path === path).map((run) => run.id));
  const ownRuns = runsOf(OWN_WORKFLOW);
  const developerRuns = runsOf(DEVELOPER_WORKFLOW);
  const setAside = (runId: number | null): boolean =>
    runId !== null && (ownRuns.has(runId) || developerRuns.has(runId));
  const checkRuns = state.checkRuns.value.filter((checkRun) => !setAside(runIdOf(checkRun)));
  const workflowRuns = state.workflowRuns.value.filter((run) => !setAside(run.id));

  const pending = [
    ...checkRuns.filter((c) => c.status !== "completed").map((c) => `${c.name} (${c.status})`),
    ...workflowRuns
      .filter((run) => run.status !== "completed")
      .map((run) => `workflow ${run.name} (${run.status})`),
    ...state.statuses.value
      .filter((status) => status.state === "pending")
      .map((status) => `status ${status.context} (pending)`),
  ];
  const bad = [
    ...checkRuns
      .filter((c) => c.status === "completed" && !PASSING.has(c.conclusion ?? ""))
      .map((c) => `${c.name} (${c.conclusion})`),
    ...workflowRuns
      .filter((run) => run.status === "completed" && !PASSING.has(run.conclusion ?? ""))
      .map((run) => `workflow ${run.name} (${run.conclusion})`),
    ...state.statuses.value
      .filter((status) => status.state !== "success" && status.state !== "pending")
      .map((status) => `status ${status.context} (${status.state})`),
  ];
  if (bad.length > 0 || pending.length > 0) {
    const parts = [
      bad.length > 0 ? `failed: ${bad.join(", ")}` : "",
      pending.length > 0 ? `not finished: ${pending.join(", ")}` : "",
    ].filter((part) => part !== "");
    return { check: failed(id, name, parts.join("; ")), pending };
  }
  if (checkRuns.length === 0) {
    const waiting = ["no check has reported on the commit yet"];
    return { check: failed(id, name, waiting[0]), pending: waiting };
  }
  const notSuccess = checkRuns
    .filter((c) => c.conclusion !== "success")
    .map((c) => `${c.name} ${c.conclusion}`);
  const evidence = [
    `${checkRuns.length} check runs completed: ${tally(checkRuns.map((c) => c.name))}`,
    notSuccess.length > 0 ? `not run: ${notSuccess.join(", ")}` : "",
    `${workflowRuns.length} workflow runs completed`,
    `${state.statuses.value.length} commit statuses`,
    ownRuns.size > 0 ? `not counted: ${ownRuns.size} runs of this workflow` : "",
    developerRuns.size > 0
      ? `not counted: ${developerRuns.size} runs of the Developer, which are about an issue`
      : "",
  ].filter((part) => part !== "");
  return { check: { id, name, pass: true, evidence: evidence.join("; ") }, pending: [] };
}

function checkHead(state: RepoState): Check {
  const id = "head-of-main";
  const name = `The commit is the head of ${state.branch}`;
  if (!state.branchHead.ok)
    return failed(id, name, `${state.branch} could not be read: ${state.branchHead.error}`);
  const pass = state.branchHead.value === state.commit;
  return {
    id,
    name,
    pass,
    evidence: pass
      ? `${state.branch} is at ${state.commit}`
      : `${state.branch} has moved to ${state.branchHead.value}; examined ${state.commit}`,
  };
}

function packageNameOf(state: RepoState): string | null {
  const pkg = parseJson(state.packageJson, "package.json");
  return pkg.ok && typeof pkg.value.name === "string" ? pkg.value.name : null;
}

interface NotesInput {
  result: Pick<Result, "commit" | "branch" | "packageName" | "version" | "tag" | "checks">;
  entries: ChangelogEntry[];
  workflow: ReleaseWorkflowFacts | null;
}

/**
 * The release notes: the changelog entries as written, then the checks with their evidence and
 * what publishing does. Every sentence below the entries states a fact read from the repository.
 */
export function renderNotes({ result, entries, workflow }: NotesInput): string {
  const { commit, branch, packageName, version, tag, checks } = result;
  const passed = checks.filter((check) => check.pass).length;
  const lines = [
    ...entries.map((entry) => `${entry.text}\n`),
    "---",
    "",
    "## Release checks",
    "",
    `\`scripts/release/prepare.ts\` checked commit \`${commit}\` of \`${branch}\`: ${passed} of ${checks.length} passed.`,
    "",
    ...checks.map(
      (check) => `- ${check.pass ? "Passed" : "FAILED"}: **${check.name}**. ${check.evidence}`,
    ),
    "",
    "## What publishing this release does",
    "",
    `- It creates the tag \`${tag}\` on commit \`${commit}\`.`,
  ];
  if (workflow && workflow.tagTrigger !== null) {
    const jobs = workflow.jobNames.length > 0 ? `: ${workflow.jobNames.join(", ")}` : "";
    lines.push(
      `- \`${RELEASE_WORKFLOW}\` runs on a pushed tag (\`on: push: tags: ${workflow.tagTrigger}\`). Its jobs${jobs}.`,
    );
  }
  // release.yml publishes a prerelease (3.0.0-rc.1) with "--tag next", and a stable version without.
  const prerelease = String(version).includes("-");
  const command = (workflow ? workflow.publishCommands : []).find(
    (candidate) => candidate.includes("--tag") === prerelease,
  );
  if (command !== undefined)
    lines.push(
      `- It publishes \`${packageName}@${version}\` to npm with provenance (\`${command}\`).`,
    );
  return `${lines.join("\n")}\n`;
}

function headlineOf(result: Omit<Result, "headline" | "notes">): string {
  const short = result.commit.slice(0, 7);
  if (result.version === null)
    return `Not ready: the version at ${short} could not be read (${result.checks[0].evidence})`;
  if (result.released) return `Nothing to release: ${result.tag} is already published`;
  if (result.ready) return `Ready: ${result.tag} at ${short} can be published`;
  const names = result.checks.filter((check) => !check.pass).map((check) => check.name);
  return `Not ready: ${result.tag} at ${short}. Failed: ${names.join("; ")}`;
}

/** Is there an unreleased version on the branch, and is it ready? */
export function evaluate(state: RepoState): Result {
  const manifests = checkManifests(state);
  const version = manifests.version;
  const packageName = packageNameOf(state);
  const base = { repo: state.repo, commit: state.commit, branch: state.branch, packageName };
  if (version === null || packageName === null) {
    const partial = {
      ...base,
      version: null,
      tag: null,
      lastPublished: null,
      checks: [manifests.check],
      ready: false,
      released: false,
      pending: [],
    };
    return { ...partial, headline: headlineOf(partial), notes: null };
  }

  const tag = `v${version}`;
  const entries: Source<ChangelogEntry[]> = state.changelog.ok
    ? { ok: true, value: parseChangelog(state.changelog.value) }
    : state.changelog;
  const workflow: Source<ReleaseWorkflowFacts> = state.releaseWorkflow.ok
    ? { ok: true, value: readReleaseWorkflow(state.releaseWorkflow.value) }
    : state.releaseWorkflow;
  const commitChecks = checkCommitChecks(state);
  const checks = [
    manifests.check,
    checkTag(state, tag),
    checkRelease(state, tag),
    checkNpm(state, packageName, version),
    checkChangelog(entries, version),
    checkReleaseWorkflow(workflow),
    commitChecks.check,
    checkHead(state),
    // The three manifests were read and parsed for the first check, or there is no version.
    checkShips(state.changes, {
      "package.json": state.packageJson.ok ? state.packageJson.value : "",
      "package-lock.json": state.packageLock.ok ? state.packageLock.value : "",
      "server.json": state.serverJson.ok ? state.serverJson.value : "",
    }),
  ];
  const lastPublished = state.npmVersions.ok ? highest(state.npmVersions.value) : null;
  const byId = (id: string): boolean => checks.some((check) => check.id === id && check.pass);
  const onNpm = state.npmVersions.ok && state.npmVersions.value.includes(version);
  const partial = {
    ...base,
    version,
    tag,
    lastPublished,
    checks,
    ready: checks.every((check) => check.pass),
    released: onNpm && state.tags.ok && !byId("no-tag") && state.releases.ok && !byId("no-release"),
    pending: commitChecks.pending,
  };
  const notes =
    entries.ok && state.npmVersions.ok
      ? renderNotes({
          result: partial,
          entries: entriesSince(entries.value, lastPublished, version),
          workflow: workflow.ok ? workflow.value : null,
        })
      : null;
  return { ...partial, headline: headlineOf(partial), notes };
}

/** Text as one cell of a Markdown table: backslashes and bars escaped, on one line. */
function cell(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\s*\n\s*/g, " ");
}

/** The report for the run summary and the terminal. */
export function renderReport(result: Result): string {
  const passed = result.checks.filter((check) => check.pass).length;
  const nothingShips = result.checks.find((check) => check.id === SHIPS_CHECK && !check.pass);
  const lines = [
    `## ${result.headline}`,
    "",
    `Commit \`${result.commit}\` of \`${result.branch}\` in ${result.repo}: ${passed} of ${result.checks.length} checks passed.`,
    "",
    // Said in a sentence too: it is the usual reason for "not ready", and no fault in the commit.
    ...(nothingShips ? [`${nothingShips.evidence}.`, ""] : []),
    "| Check | Result | Evidence |",
    "| --- | --- | --- |",
    ...result.checks.map(
      (check) =>
        `| ${cell(check.name)} | ${check.pass ? "pass" : "FAIL"} | ${cell(check.evidence)} |`,
    ),
    "",
  ];
  return lines.join("\n");
}
