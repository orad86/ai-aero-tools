// The Developer agent's guard: decides, with no model, whether the change a run built may become a
// pull request. docs/agents.md explains the rules to the maintainer.
//
//   npx tsx scripts/developer-guard.ts --base origin/main --head refs/agent-run/head [--issue 12 --repo owner/name]
//
// It reads the commits and the diff between the two refs with git, never checks the head out and
// never runs anything from it. Output: one line of JSON on stdout, the refusals in words on stderr,
// and a table in $GITHUB_STEP_SUMMARY when set.
//
// Exit codes: 0 = allowed, 1 = refused, 2 = could not read something it needs. Only 0 lets the run
// go on: a diff the guard could not read is never taken for a clean one.
//
// It runs in the publish job, before anything is pushed: the branch a run built reaches that job as
// a file (a git bundle), and a refused change never reaches the repository at all.
//
// Not covered: whether the change is right, whether it does what the issue asked, and a secret in a
// form the patterns below do not know. CI's secret scan (gitleaks) runs on the pull request, and
// the maintainer reviews it.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

export const LIMITS = {
  /**
   * Files and changed lines (added plus removed) one pull request may hold. Of the 43 pull requests
   * merged from 2026-12-08 to 2027-01-01, 25 stayed within both numbers, the largest of them with 32
   * files and 2,365 lines; the other 18 were several features at once, a dataset rebuild or an
   * import. The maintainer's review is the team's limit, so a larger change is theirs to split or
   * to take over.
   */
  maxFiles: 40,
  maxChangedLines: 3000,
};

/** The agent commits as the Claude GitHub App. A commit under another name is not the run's. */
export const AGENT_EMAILS: readonly string[] = ["41898282+claude[bot]@users.noreply.github.com"];

/**
 * Data files a script builds (AGENTS.md: "Generated data files are rebuilt by their script, never
 * edited", docs/data-pipeline.md). The guard cannot tell a rebuild from a hand edit, so either one
 * goes to the maintainer. tests/scripts/developer-guard.test.ts checks this list against src/data/.
 */
export const GENERATED_DATA: readonly string[] = [
  "src/data/airports.ts",
  "src/data/airway-graph.ts",
  "src/data/airway-supplement.json",
  "src/data/countries.ts",
  "src/data/cvfr-graph-il.ts",
  "src/data/faa-aircraft-database.json",
  "src/data/land-polygons.ts",
  "src/data/runway-lengths.ts",
  "src/data/typical-fuel-flow.ts",
  "src/data/us-fixes.json",
  "src/data/vfr-waypoints-il.ts",
  "src/data/waypoints.ts",
];

/** A read that failed. The guard exits 2 on it. */
export class ReadError extends Error {}

// ---------------------------------------------------------------------------------------------
// What the guard reads
// ---------------------------------------------------------------------------------------------

export interface ChangedFile {
  path: string;
  /** Git's letter: A added, M modified, D deleted, T type changed. Renames are read as D and A. */
  status: string;
  /** The file's mode after the change ("100644", "120000" for a link, "000000" when deleted). */
  mode: string;
  /** Null for a binary file: git counts no lines in one. */
  added: number | null;
  removed: number | null;
}

export interface Commit {
  sha: string;
  authorEmail: string;
  committerEmail: string;
  message: string;
}

/** A file's text before and after. Null = the file does not exist on that side. */
export interface Versions {
  before: string | null;
  after: string | null;
}

export interface Change {
  /** The two commits compared: where the head left the base, and the head. */
  from: string;
  to: string;
  files: ChangedFile[];
  commits: Commit[];
  /** Present when the change touches the file. */
  packageJson?: Versions;
  packageLock?: Versions;
  /** Every line the change adds, with the file it is added to. */
  addedLines: { path: string; text: string }[];
}

export interface Refusal {
  rule: string;
  /** The file, when the rule is about one. */
  path: string | null;
  why: string;
}

export interface Verdict {
  allowed: boolean;
  refusals: Refusal[];
  counted: { files: number; added: number; removed: number; commits: number };
  limits: typeof LIMITS;
  /** The commits the verdict is about. Only this head may be published on it. */
  judged: { from: string; to: string };
}

// ---------------------------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------------------------

const AGENT_FILES = ["agents.md", "claude.md", "claude.local.md"];

/** Why a path belongs to the maintainer alone, or null. Paths compare without case. */
export function protectedPath(path: string): string | null {
  const lower = path.toLowerCase();
  const parts = lower.split("/");
  const name = parts[parts.length - 1] ?? "";
  if (parts[0] === ".github") {
    return "workflows, the agents' instructions and the repository's settings decide what runs with its permissions";
  }
  if (AGENT_FILES.includes(name)) return "it instructs the agents and the reviewer";
  if (parts.includes(".claude") || name === ".mcp.json") {
    return "it configures the tools an agent runs with";
  }
  if (lower === "roadmap.md") return "it is the maintainer's statement of direction";
  if (parts[0] === ".husky" || lower === ".gitmodules" || lower === ".gitattributes") {
    return "it changes what git runs or fetches on a maintainer's machine";
  }
  if (
    /^scripts\/developer-[^/]*$/.test(lower) ||
    /^tests\/scripts\/developer-[^/]*$/.test(lower) ||
    /^tests\/fixtures\/developer-[^/]*\//.test(lower)
  ) {
    return "it is the agent's own gate or guard, or a test of one";
  }
  // release-prepare.yml runs these on every push to main, in a job that may write.
  if (/^(scripts|tests|tests\/fixtures)\/release\//.test(lower)) {
    return "it is the release's own gate, which runs on main with write access, or a test of it";
  }
  if (lower === "dockerfile") return "the image a release publishes is built from it";
  return null;
}

const SECRET_NAMES: readonly RegExp[] = [
  /^\.env(\..+)?$/,
  /\.(pem|key|p12|pfx|jks|keystore|tfstate|secret)$/,
  /^id_(rsa|dsa|ecdsa|ed25519)/,
  /^\.(npmrc|netrc|pypirc|htpasswd)$/,
  /^credentials(\..+)?$/,
  /^secrets?\.(json|ya?ml|toml|txt|env)$/,
  /^service[-_]?account.*\.json$/,
];

/** A file whose name says it holds a secret. `.env.example` is the documented template. */
export function secretLookingFile(path: string): boolean {
  const name = (path.split("/").pop() ?? "").toLowerCase();
  if (name === ".env.example") return false;
  return SECRET_NAMES.some((pattern) => pattern.test(name));
}

/** Text that is a credential by its form. Each is reported by name, never by the text found. */
const SECRET_TEXT: readonly { name: string; pattern: RegExp }[] = [
  { name: "a private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "a GitHub token", pattern: /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{22,})/ },
  { name: "an Anthropic key or token", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "an OpenAI key", pattern: /\bsk-(proj-)?[A-Za-z0-9]{40,}/ },
  { name: "an AWS access key", pattern: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: "an npm token", pattern: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { name: "a Slack token", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
];

export function secretInText(text: string): string | null {
  return SECRET_TEXT.find((kind) => kind.pattern.test(text))?.name ?? null;
}

/**
 * GitHub's closing keywords, before "#12", "owner/name#12", "GH-12" or the address of an issue or
 * pull request. Groups: the keyword, the gap, the repository before "#", the number after "#", the
 * repository in an address, the number in an address, the number after "GH-". The gap may be
 * empty: taking "fixes#12" for a closing line refuses too much, never too little.
 */
export const CLOSING =
  /\b(close[sd]?|fix(?:e[sd])?|resolve[sd]?)(\s*:?\s*)(?:([\w.-]+\/[\w.-]+)?#(\d+)|https?:\/\/(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)|GH-(\d+))/gi;

/** The issues, other than the run's own, that this text would close when it reaches main. */
export function closesOtherIssue(text: string, issue: number, repo: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(CLOSING)) {
    const target = (match[3] ?? match[5] ?? repo).toLowerCase();
    const number = Number(match[4] ?? match[6] ?? match[7]);
    const own = target === repo.toLowerCase();
    if (own && number === issue) continue;
    found.add(own ? `#${number}` : `${target}#${number}`);
  }
  return [...found];
}

type Json = Record<string, unknown>;

function parseObject(text: string): Json | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Json)
      : null;
  } catch {
    return null;
  }
}

/** The top-level keys whose values differ, other than those in `ignore`. */
function changedKeys(before: Json, after: Json, ignore: readonly string[]): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => !ignore.includes(key))
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .sort();
}

/** Why a change to package.json is refused, or null. Only its "version" may change. */
export function packageJsonRefusal(versions: Versions): string | null {
  if (versions.before === null) return "the change adds package.json";
  if (versions.after === null) return "the change deletes package.json";
  const before = parseObject(versions.before);
  const after = parseObject(versions.after);
  if (!before || !after) return "package.json cannot be read as a JSON object";
  const changed = changedKeys(before, after, ["version"]);
  if (changed.length === 0) return null;
  return `it changes ${changed.map((key) => `"${key}"`).join(", ")}: only "version" may change, because scripts and dependencies decide what code runs on install, in CI and on release`;
}

/** Why a change to package-lock.json is refused, or null. Only the package's own version may change. */
export function packageLockRefusal(versions: Versions): string | null {
  if (versions.before === null) return "the change adds package-lock.json";
  if (versions.after === null) return "the change deletes package-lock.json";
  const before = parseObject(versions.before);
  const after = parseObject(versions.after);
  if (!before || !after) return "package-lock.json cannot be read as a JSON object";
  const own = (lock: Json): Json => {
    const packages = lock.packages;
    const root =
      typeof packages === "object" && packages !== null ? (packages as Json)[""] : undefined;
    return typeof root === "object" && root !== null ? (root as Json) : {};
  };
  const others = (lock: Json): Json => {
    const packages =
      typeof lock.packages === "object" && lock.packages !== null ? (lock.packages as Json) : {};
    return Object.fromEntries(Object.entries(packages).filter(([key]) => key !== ""));
  };
  const outside =
    changedKeys(before, after, ["version", "packages"]).length > 0 ||
    changedKeys(own(before), own(after), ["version"]).length > 0 ||
    JSON.stringify(others(before)) !== JSON.stringify(others(after));
  return outside
    ? "it changes more than the package's own version: the dependencies a maintainer installs are theirs to change"
    : null;
}

/** The run the change belongs to, when the guard is told: its commits may close that issue only. */
export interface RunOf {
  issue: number;
  /** owner/name */
  repo: string;
}

/** The verdict for one change. Pure: reads nothing. */
export function judge(change: Change, run?: RunOf): Verdict {
  const refusals: Refusal[] = [];
  const refuse = (rule: string, path: string | null, why: string) =>
    refusals.push({ rule, path, why });

  if (change.files.length === 0) {
    refuse("empty", null, "the branch changes no file: there is nothing to open");
  }

  for (const file of change.files) {
    const reason = protectedPath(file.path);
    if (reason) refuse("protected-path", file.path, `only the maintainer changes it: ${reason}`);
    if (secretLookingFile(file.path)) {
      refuse("secret-file", file.path, "its name says it holds a secret");
    }
    if (GENERATED_DATA.includes(file.path)) {
      refuse(
        "generated-data",
        file.path,
        "a script builds it, and the guard cannot tell a rebuild from a hand edit",
      );
    }
    if (file.mode === "120000") {
      refuse("link", file.path, "it is a symbolic link, which can point outside the repository");
    }
    if (file.mode === "160000") refuse("link", file.path, "it is a submodule");
    if (file.status !== "D" && (file.added === null || file.removed === null)) {
      refuse("binary", file.path, "it is a binary file: its change cannot be read in a review");
    }
  }

  if (change.packageJson) {
    const why = packageJsonRefusal(change.packageJson);
    if (why) refuse("package-json", "package.json", why);
  }
  if (change.packageLock) {
    const why = packageLockRefusal(change.packageLock);
    if (why) refuse("package-lock", "package-lock.json", why);
  }

  const seen = new Set<string>();
  for (const line of change.addedLines) {
    const kind = secretInText(line.text);
    if (!kind || seen.has(`${line.path}\n${kind}`)) continue;
    seen.add(`${line.path}\n${kind}`);
    refuse("secret-text", line.path, `a line it adds has the form of ${kind}`);
  }

  const added = change.files.reduce((sum, file) => sum + (file.added ?? 0), 0);
  const removed = change.files.reduce((sum, file) => sum + (file.removed ?? 0), 0);
  if (change.files.length > LIMITS.maxFiles) {
    refuse(
      "size",
      null,
      `it changes ${change.files.length} files and the limit is ${LIMITS.maxFiles}`,
    );
  }
  if (added + removed > LIMITS.maxChangedLines) {
    refuse(
      "size",
      null,
      `it changes ${added + removed} lines (${added} added, ${removed} removed) and the limit is ${LIMITS.maxChangedLines}`,
    );
  }

  if (change.commits.length === 0) {
    refuse("commits", null, "the branch has no commit of its own");
  }
  const agents = AGENT_EMAILS.map((email) => email.toLowerCase());
  for (const commit of change.commits) {
    const foreign = [commit.authorEmail, commit.committerEmail].find(
      (email) => !agents.includes(email.toLowerCase()),
    );
    if (foreign !== undefined) {
      refuse(
        "commit-author",
        null,
        `commit ${commit.sha.slice(0, 12)} does not carry the agent's address (${AGENT_EMAILS[0]}) as author and committer: a run's commits are the agent's and nobody else's`,
      );
    }
    const closed = run ? closesOtherIssue(commit.message, run.issue, run.repo) : [];
    if (closed.length > 0) {
      refuse(
        "commit-message",
        null,
        `the message of commit ${commit.sha.slice(0, 12)} would close ${closed.join(", ")} on merge, and the run builds issue #${run?.issue} only`,
      );
    }
  }

  return {
    allowed: refusals.length === 0,
    refusals,
    counted: { files: change.files.length, added, removed, commits: change.commits.length },
    limits: LIMITS,
    judged: { from: change.from, to: change.to },
  };
}

// ---------------------------------------------------------------------------------------------
// Reading git
// ---------------------------------------------------------------------------------------------

/** Runs git with these arguments and returns its stdout. Throws when git fails. */
export type Git = (args: readonly string[]) => string;

export function gitIn(directory: string): Git {
  return (args) =>
    execFileSync("git", ["-C", directory, ...args], {
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
}

const DIFF = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames"];

function show(git: Git, ref: string, path: string): string | null {
  try {
    return git(["show", `${ref}:${path}`]);
  } catch {
    return null;
  }
}

/** The change between the point `head` left `base` and `head`. Throws ReadError when git fails. */
export function readChange(git: Git, base: string, head: string): Change {
  const run = (args: readonly string[], what: string): string => {
    try {
      return git(args);
    } catch (error) {
      const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
      throw new ReadError(`Could not read ${what}: ${message}`);
    }
  };
  const from = run(["merge-base", base, head], `where ${head} left ${base}`).trim();
  const to = run(["rev-parse", "--verify", `${head}^{commit}`], `the commit of ${head}`).trim();
  if (!/^[0-9a-f]{40,64}$/.test(from) || !/^[0-9a-f]{40,64}$/.test(to)) {
    throw new ReadError(`Could not read the commits of ${base} and ${head}`);
  }

  // --raw -z: ":<old mode> <new mode> <old sha> <new sha> <status>\0<path>\0" for each file.
  const raw = run([...DIFF, "--raw", "-z", from, to], "the changed files").split("\0");
  const modes = new Map<string, { status: string; mode: string }>();
  for (let index = 0; index + 1 < raw.length; index += 2) {
    const fields = (raw[index] ?? "").split(" ");
    const path = raw[index + 1];
    const mode = fields[1];
    const status = fields[4];
    if (path === undefined || mode === undefined || status === undefined) {
      throw new ReadError("Could not read the changed files: git's answer has another form");
    }
    modes.set(path, { status: status.charAt(0), mode });
  }
  // --numstat -z: "<added>\t<removed>\t<path>\0", with "-" for both counts of a binary file.
  const files: ChangedFile[] = [];
  for (const entry of run([...DIFF, "--numstat", "-z", from, to], "the changed lines").split(
    "\0",
  )) {
    if (entry === "") continue;
    const [added, removed, ...rest] = entry.split("\t");
    const path = rest.join("\t");
    const found = modes.get(path);
    if (added === undefined || removed === undefined || !found) {
      throw new ReadError("Could not read the changed lines: git's answer has another form");
    }
    files.push({
      path,
      status: found.status,
      mode: found.mode,
      added: added === "-" ? null : Number(added),
      removed: removed === "-" ? null : Number(removed),
    });
  }
  if (files.length !== modes.size) {
    throw new ReadError("Could not read the change: git lists the files in two ways that differ");
  }

  // One record for each commit: fields end with the unit separator, records with the record separator.
  const commits = run(
    ["log", "--format=%H%x1f%ae%x1f%ce%x1f%B%x1e", `${from}..${to}`],
    "the commits",
  )
    .split("\x1e")
    .map((record) => record.replace(/^\n/, ""))
    .filter((record) => record !== "")
    .map((record): Commit => {
      const [sha = "", authorEmail = "", committerEmail = "", message = ""] = record.split("\x1f");
      return { sha, authorEmail, committerEmail, message };
    });

  // Between "diff --git" and the first "@@" is a file's header, where "+++ b/<path>" names it. After
  // that every line that starts with "+" is one the change adds, a line of "++" included.
  const addedLines: Change["addedLines"] = [];
  let path = "";
  let header = false;
  for (const line of run(
    ["-c", "core.quotePath=false", ...DIFF, "-U0", from, to],
    "the diff",
  ).split("\n")) {
    if (line.startsWith("diff --git ")) header = true;
    else if (header && line.startsWith("+++ "))
      path = line.slice(4).replace(/^b\//, "").replace(/\t$/, "");
    else if (header && line.startsWith("@@ ")) header = false;
    else if (!header && line.startsWith("+")) addedLines.push({ path, text: line.slice(1) });
  }

  const versions = (name: string): Versions | undefined =>
    modes.has(name) ? { before: show(git, from, name), after: show(git, to, name) } : undefined;
  return {
    from,
    to,
    files,
    commits,
    addedLines,
    packageJson: versions("package.json"),
    packageLock: versions("package-lock.json"),
  };
}

// ---------------------------------------------------------------------------------------------
// Saying it
// ---------------------------------------------------------------------------------------------

/** Untrusted text on one line, safe in a log and inside a Markdown code span. */
export function shown(text: string): string {
  const printable = [...text]
    .map((char) => ((char.codePointAt(0) ?? 0) < 0x20 || char === "\u007f" ? "?" : char))
    .join("");
  const cut = printable.length > 160 ? `${printable.slice(0, 160)}…` : printable;
  return cut.replace(/`/g, "'");
}

/** The refusals as Markdown list items, for the job summary and the comment on the issue. */
export function refusalLines(verdict: Verdict, most = 30): string[] {
  const lines = verdict.refusals
    .slice(0, most)
    .map(
      (refusal) =>
        `- ${refusal.path === null ? "" : `\`${shown(refusal.path)}\`: `}${shown(refusal.why)}`,
    );
  if (verdict.refusals.length > most) {
    lines.push(`- and ${verdict.refusals.length - most} more of the same kinds`);
  }
  return lines;
}

export function summary(verdict: Verdict): string {
  const { counted, limits } = verdict;
  return [
    `### Developer guard: ${verdict.allowed ? "allowed" : "refused"}`,
    "",
    `${counted.files} files (limit ${limits.maxFiles}), ${counted.added + counted.removed} changed lines (limit ${limits.maxChangedLines}), ${counted.commits} commits.`,
    "",
    ...refusalLines(verdict),
    "",
  ].join("\n");
}

function argument(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

export function main(
  argv: readonly string[],
  git: Git = gitIn(process.cwd()),
): { exitCode: 0 | 1 | 2; line: string; words: string; verdict: Verdict | null } {
  const base = argument(argv, "--base");
  const head = argument(argv, "--head");
  const issue = Number(argument(argv, "--issue"));
  const repo = argument(argv, "--repo");
  try {
    if (!base || !head) throw new ReadError("Pass --base <ref> and --head <ref>.");
    const run = Number.isInteger(issue) && issue > 0 && repo ? { issue, repo } : undefined;
    const verdict = judge(readChange(git, base, head), run);
    return {
      exitCode: verdict.allowed ? 0 : 1,
      line: JSON.stringify(verdict),
      words: summary(verdict),
      verdict,
    };
  } catch (error) {
    if (!(error instanceof ReadError)) throw error;
    return {
      exitCode: 2,
      line: JSON.stringify({ allowed: false, couldNotRead: true, reason: error.message }),
      words: `### Developer guard: could not read the change\n\n${shown(error.message)}\n`,
      verdict: null,
    };
  }
}

if (require.main === module) {
  const result = main(process.argv.slice(2));
  console.log(result.line);
  console.error(result.words);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.words);
  process.exitCode = result.exitCode;
}
