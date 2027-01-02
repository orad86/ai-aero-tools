// The Release Engineer's first half: is there an unreleased version on main, and is it ready?
//
//   npx tsx scripts/release/prepare.ts                      reports on the head of main; files nothing
//   npx tsx scripts/release/prepare.ts --commit <sha>       reports on that commit
//   npx tsx scripts/release/prepare.ts --wait-minutes 45    waits that long for unfinished checks
//   npx tsx scripts/release/prepare.ts --file               when ready, files the draft release and the issue
//   npx tsx scripts/release/prepare.ts --notes-out <file>   also writes the release notes to a file
//
// It reads GitHub through the gh CLI (GH_TOKEN) and npm through "npm view". It never creates a tag,
// never publishes a release and never runs "npm publish": with --file it writes a draft release and
// an issue, and the owner publishes. docs/agents.md ("Releases") describes the whole flow.
//
// The exit code is 0 whenever it could answer, ready or not; the answer is in the report.

import { appendFileSync, writeFileSync } from "node:fs";

import type {
  CheckRun,
  CommitStatus,
  ReleaseRef,
  RepoState,
  Result,
  WorkflowRun,
} from "./evaluate";
import { evaluate, publishedTag, RELEASE_WORKFLOW, renderReport } from "./evaluate";
import type { Source } from "./evaluate";
import { fileRelease, issueTitle, openReleaseIssues } from "./file";
import type { GitHub } from "./github";
import { gh, npmVersions, read } from "./github";
import type { ChangedFile, Changes } from "./ships";
import { SHIPS_CHECK, VERSION_MANIFESTS } from "./ships";

export interface Readers {
  github: GitHub;
  npmVersions: (packageName: string) => string[];
}

function flatten<T>(pages: unknown[], key?: string): T[] {
  return pages.reduce<T[]>(
    (all, page) =>
      all.concat(((key ? (page as Record<string, unknown>)[key] : page) as T[] | undefined) ?? []),
    [],
  );
}

/**
 * A list GitHub returns inside an object with its total_count, every page joined. A list that comes
 * back shorter than its count is refused: a check that was not read must not count as passed.
 */
function counted<T>(pages: unknown[], key: string): T[] {
  const items = flatten<T>(pages, key);
  const total = (pages[0] as { total_count?: unknown } | undefined)?.total_count;
  if (typeof total !== "number") throw new Error(`no total_count with the ${key}`);
  if (items.length < total) throw new Error(`read ${items.length} of ${total} ${key}`);
  return items;
}

type Volatile = Pick<RepoState, "branchHead" | "checkRuns" | "workflowRuns" | "statuses">;

/** The facts that change while checks run: the branch head and the commit's checks. */
export function collectChecks(
  { github }: Readers,
  repo: string,
  branch: string,
  commit: string,
): Volatile {
  return {
    branchHead: read(() => {
      const found = github.get(`repos/${repo}/branches/${branch}`) as { commit: { sha: string } };
      return found.commit.sha;
    }),
    checkRuns: read(() =>
      counted<CheckRun>(
        github.getPages(`repos/${repo}/commits/${commit}/check-runs?per_page=100`),
        "check_runs",
      ),
    ),
    workflowRuns: read(() =>
      counted<WorkflowRun>(
        github.getPages(`repos/${repo}/actions/runs?head_sha=${commit}&per_page=100`),
        "workflow_runs",
      ),
    ),
    // The combined status lists 30 statuses a page unless asked for more: every page is read.
    statuses: read(() =>
      counted<CommitStatus>(
        github.getPages(`repos/${repo}/commits/${commit}/status?per_page=100`),
        "statuses",
      ),
    ),
  };
}

/**
 * GitHub lists at most this many files for a comparison, all with its first page, and does not say
 * when it stopped (REST reference, "Compare two commits"): a list this long is treated as cut.
 */
export const COMPARE_FILE_LIMIT = 300;

interface Comparison {
  status?: unknown;
  base_commit?: { sha?: unknown };
  files?: ChangedFile[];
}

/** What differs between the last published version (npm's latest, at its tag) and the commit. */
function readChanges(
  github: GitHub,
  at: { repo: string; commit: string },
  published: { npmVersions: Source<string[]>; tags: Source<string[]> },
): Changes {
  const { npmVersions: versions, tags } = published;
  if (!versions.ok) throw new Error(`npm could not be read: ${versions.error}`);
  if (!tags.ok) throw new Error(`the tags could not be read: ${tags.error}`);
  const base = publishedTag(versions.value, tags.value);
  // One commit a page keeps the answer small: the files all come with the first page.
  const comparison = github.get(
    `repos/${at.repo}/compare/${base}...${at.commit}?per_page=1`,
  ) as Comparison;
  const { status, files } = comparison;
  const baseCommit = comparison.base_commit?.sha;
  // "ahead" or "identical": the tag is the commit or an ancestor of it, so the files listed are
  // exactly those that differ between the two.
  if (status !== "ahead" && status !== "identical")
    throw new Error(`${base} is not an ancestor of the commit: GitHub calls the commit ${status}`);
  if (!Array.isArray(files) || typeof baseCommit !== "string")
    throw new Error(`the comparison with ${base} has no list of files`);
  const manifestsAtBase: Record<string, string> = {};
  for (const file of files)
    if (VERSION_MANIFESTS.includes(file.filename) && file.status === "modified")
      manifestsAtBase[file.filename] = github.getText(
        `repos/${at.repo}/contents/${file.filename}?ref=${baseCommit}`,
      );
  return {
    base,
    files: files.map(({ filename, status: change, previous_filename }) => ({
      filename,
      status: change,
      ...(previous_filename === undefined ? {} : { previous_filename }),
    })),
    cut: files.length >= COMPARE_FILE_LIMIT,
    manifestsAtBase,
  };
}

/** Everything evaluate() needs, read at one commit. */
export function collect(readers: Readers, repo: string, branch: string, commit: string): RepoState {
  const { github } = readers;
  const file = (path: string) =>
    read(() => github.getText(`repos/${repo}/contents/${path}?ref=${commit}`));
  const packageJson = file("package.json");
  const tags = read(() =>
    flatten<{ ref: string }>(
      github.getPages(`repos/${repo}/git/matching-refs/tags/v?per_page=100`),
    ).map((tag) => tag.ref.replace(/^refs\/tags\//, "")),
  );
  const versions = read(() => {
    if (!packageJson.ok) throw new Error("package.json could not be read");
    const name: unknown = (JSON.parse(packageJson.value) as { name?: unknown }).name;
    if (typeof name !== "string") throw new Error("package.json has no name");
    return readers.npmVersions(name);
  });
  return {
    repo,
    commit,
    branch,
    packageJson,
    packageLock: file("package-lock.json"),
    serverJson: file("server.json"),
    changelog: file("CHANGELOG.md"),
    releaseWorkflow: file(RELEASE_WORKFLOW),
    tags,
    releases: read(() =>
      flatten<ReleaseRef>(github.getPages(`repos/${repo}/releases?per_page=100`)),
    ),
    npmVersions: versions,
    changes: read(() => readChanges(github, { repo, commit }, { npmVersions: versions, tags })),
    ...collectChecks(readers, repo, branch, commit),
  };
}

/**
 * What an earlier run filed for this version, for a run that finds nothing ships. They are left as
 * they are, and nothing is sent: deleting a draft and closing an issue are the owner's to do.
 */
export function earlierFilings(github: GitHub, result: Result): string[] {
  const { repo, tag, version } = result;
  if (tag === null || version === null) return [];
  const lines: string[] = [];
  const draft = read(() =>
    flatten<ReleaseRef>(github.getPages(`repos/${repo}/releases?per_page=100`)).find(
      (release) => release.tag_name === tag && release.draft,
    ),
  );
  if (!draft.ok) lines.push(`Whether a draft release ${tag} exists could not be read.`);
  else if (draft.value)
    lines.push(`An earlier run filed the draft release ${tag}: ${draft.value.html_url}`);
  const issue = read(() =>
    openReleaseIssues(github, repo).find((open) => open.title === issueTitle(version)),
  );
  if (!issue.ok) lines.push(`Whether an issue "${issueTitle(version)}" is open could not be read.`);
  else if (issue.value)
    lines.push(`An earlier run opened the issue #${issue.value.number}: ${issue.value.html_url}`);
  if ((draft.ok && draft.value) || (issue.ok && issue.value))
    lines.push("Nothing of this was closed or deleted: that is the owner's to do.");
  return lines;
}

export interface WaitOptions {
  waitMinutes: number;
  pollSeconds: number;
  sleep: (milliseconds: number) => void;
  now: () => number;
  log: (line: string) => void;
}

/**
 * Evaluates, and while the only thing missing is checks that have not finished, waits and reads
 * them again, up to waitMinutes. A check still unfinished at the end means "not ready".
 */
export function evaluateWaiting(readers: Readers, state: RepoState, options: WaitOptions): Result {
  const deadline = options.now() + options.waitMinutes * 60_000;
  let current = state;
  for (;;) {
    const result = evaluate(current);
    const othersPass = result.checks.every((check) => check.pass || check.id === "checks-passed");
    if (result.pending.length === 0 || !othersPass || options.now() >= deadline) return result;
    options.log(`Waiting for: ${result.pending.join(", ")}`);
    options.sleep(options.pollSeconds * 1000);
    current = {
      ...current,
      ...collectChecks(readers, current.repo, current.branch, current.commit),
    };
  }
}

interface Options {
  repo: string;
  branch: string;
  commit: string | null;
  file: boolean;
  waitMinutes: number;
  notesOut: string | null;
  assignee: string | null;
}

export function parseArgs(argv: string[], env: NodeJS.ProcessEnv): Options {
  const options: Options = {
    repo: env.GITHUB_REPOSITORY ?? "orad86/ai-aero-tools",
    branch: "main",
    commit: null,
    file: false,
    waitMinutes: 0,
    notesOut: null,
    assignee: null,
  };
  const valued: Record<string, (value: string) => void> = {
    "--repo": (value) => (options.repo = value),
    "--branch": (value) => (options.branch = value),
    "--commit": (value) => (options.commit = value),
    "--notes-out": (value) => (options.notesOut = value),
    "--assignee": (value) => (options.assignee = value),
    "--wait-minutes": (value) => (options.waitMinutes = Number(value)),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--file") options.file = true;
    else if (arg === "--dry-run") options.file = false;
    else if (valued[arg] && argv[index + 1] !== undefined) valued[arg](argv[(index += 1)]);
    else throw new Error(`unknown or incomplete argument: ${arg}`);
  }
  if (argv.includes("--file") && argv.includes("--dry-run"))
    throw new Error("--file and --dry-run exclude each other");
  if (!/^[\w.-]+\/[\w.-]+$/.test(options.repo))
    throw new Error(`not a repository: ${options.repo}`);
  if (options.commit !== null && !/^[0-9a-f]{40}$/.test(options.commit))
    throw new Error(`--commit takes a full commit SHA, not ${options.commit}`);
  if (!Number.isFinite(options.waitMinutes) || options.waitMinutes < 0)
    throw new Error("--wait-minutes takes a number of minutes");
  return options;
}

function sleepSync(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function main(): void {
  const options = parseArgs(process.argv.slice(2), process.env);
  const readers: Readers = { github: gh, npmVersions };
  const { repo, branch } = options;
  const commit =
    options.commit ??
    (gh.get(`repos/${repo}/branches/${branch}`) as { commit: { sha: string } }).commit.sha;

  const waited = evaluateWaiting(readers, collect(readers, repo, branch, commit), {
    waitMinutes: options.waitMinutes,
    pollSeconds: 30,
    sleep: sleepSync,
    now: Date.now,
    log: (line) => console.log(line),
  });
  // After a wait, everything is read again: a tag, a release or a newer commit may have appeared.
  const result =
    options.waitMinutes > 0 && waited.ready
      ? evaluate(collect(readers, repo, branch, commit))
      : waited;

  const lines = [renderReport(result)];
  if (result.ready && options.file) {
    const filed = fileRelease(gh, result, options.assignee ?? repo.split("/")[0]);
    lines.push(...filed.actions.map((action) => `- ${action}`), "");
  } else if (result.ready) {
    lines.push("Dry run: no draft release and no issue were filed.", "");
  } else {
    lines.push("Nothing was filed.", "");
    if (result.checks.some((check) => check.id === SHIPS_CHECK && !check.pass))
      lines.push(...earlierFilings(gh, result).map((line) => `- ${line}`), "");
  }
  if (result.notes !== null) {
    lines.push("<details><summary>Release notes as they would be filed</summary>", "");
    lines.push(result.notes, "</details>", "");
    if (options.notesOut !== null) writeFileSync(options.notesOut, result.notes);
  }
  const report = lines.join("\n");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  if (process.env.GITHUB_ACTIONS)
    console.log(`::${result.ready || result.released ? "notice" : "warning"}::${result.headline}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`release/prepare: ${(error as Error).message}`);
    process.exit(1);
  }
}
