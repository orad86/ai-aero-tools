// The Developer agent's gate: decides, with no model, whether the Developer may start a run and on
// which issue. docs/agents.md explains the rules to the maintainer.
//
//   GITHUB_TOKEN=... AGENT_PACE=normal npx tsx scripts/developer-gate.ts --repo owner/name
//
// Input: AGENT_PACE (the repository variable of that name, passed in by the workflow), AGENT_LOGINS
// (optional, the agent's accounts, comma-separated), GITHUB_REPOSITORY or --repo, GITHUB_TOKEN or
// GH_TOKEN. Output: one line of JSON on stdout, and the same decision in $GITHUB_OUTPUT when set.
//
// A sprint carries its own start time ("sprint: <topic> from 2027-01-02T09:00Z") because the token a
// workflow gets cannot read when a repository variable was set: GET .../actions/variables answers
// 403 with every permission a workflow can ask for (tried in Actions on 2027-01-01).
//
// Exit codes: 0 = decided (run or do not run), 2 = could not read something it needs. A read that
// fails is never taken for "nothing there": the gate stops instead of deciding on half the facts.
//
// Not covered: a pull request tied to an issue only through the "Development" box or a commit
// message (GitHub records no cross-reference for those), and a claim made in a comment.

import { appendFileSync } from "node:fs";

export const DEFAULTS = {
  /** The accounts the agent's pull requests come from. */
  agentLogins: ["claude[bot]"] as readonly string[],
  readyLabel: "agent-ready",
  workingLabel: "agent-working",
  /** A run stopped on the issue and the owner has not answered: the agent does not take it again. */
  needsOwnerLabel: "needs-owner",
  /** A pull request with this label counts as the agent's, whoever opened it. */
  agentPrLabel: "agent",
  /** Issues kept for people: the agent never takes one, whatever else it is labelled. */
  reservedLabels: ["good first issue", "help wanted"] as readonly string[],
  maxOpenAgentPrs: 2,
  maxAgentPrAgeDays: 5,
  sprintHours: 24,
};

export interface GateConfig {
  /** "owner/name". */
  repo: string;
  /** The only account whose agent-ready label counts. */
  owner: string;
  agentLogins: readonly string[];
}

/** A read that failed. The gate exits 2 on it. */
export class ReadError extends Error {}

// ---------------------------------------------------------------------------------------------
// Pace
// ---------------------------------------------------------------------------------------------

export type Pace =
  | { kind: "pause" | "normal" | "live"; note: string | null }
  | { kind: "sprint"; topic: string; from: string; note: null };

const SPRINT_EXAMPLE = '"sprint: <topic> from 2027-01-02T09:00Z"';
const UTC_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** The pace a value of AGENT_PACE stands for. Anything that is not a pace is `pause`. */
export function parsePace(raw: string | undefined): Pace {
  const value = (raw ?? "").trim();
  const pause = (note: string): Pace => ({ kind: "pause", note });
  if (value === "") return pause("the repository variable AGENT_PACE is not set");
  const lower = value.toLowerCase();
  if (lower === "pause" || lower === "normal" || lower === "live") {
    return { kind: lower, note: null };
  }
  const shown = JSON.stringify(value);
  if (!/^sprint\s*:/i.test(value)) {
    return pause(`AGENT_PACE is ${shown}, which is not pause, normal, live or ${SPRINT_EXAMPLE}`);
  }
  // The last "from" is the start time, so a topic may hold the word.
  const sprint = /^sprint\s*:\s*(.+)\s+from\s+(\S+)$/i.exec(value);
  const topic = sprint?.[1]?.trim() ?? "";
  const from = sprint?.[2] ?? "";
  if (topic === "" || !UTC_TIME.test(from) || Number.isNaN(Date.parse(from))) {
    return pause(
      `AGENT_PACE is ${shown}: a sprint needs a topic and its start time, as in ${SPRINT_EXAMPLE}`,
    );
  }
  return { kind: "sprint", topic, from, note: null };
}

// ---------------------------------------------------------------------------------------------
// What the gate reads, reduced to the fields it uses (GitHub REST API shapes)
// ---------------------------------------------------------------------------------------------

interface Labelled {
  labels: { name: string }[];
}

export interface ApiPull extends Labelled {
  number: number;
  created_at: string;
  user: { login: string } | null;
}

export interface ApiIssue extends Labelled {
  number: number;
  title: string;
  created_at: string;
  assignees: { login: string }[];
  /** Present when the "issue" is a pull request: the issues list returns both. */
  pull_request?: unknown;
}

export interface ApiTimelineEvent {
  event: string;
  created_at?: string;
  actor?: { login: string } | null;
  label?: { name: string };
  source?: {
    issue?: {
      number: number;
      pull_request?: unknown;
      repository?: { full_name: string };
      user?: { login: string } | null;
      labels?: { name: string }[];
      body?: string | null;
    };
  };
}

/** The last edit of an issue's text (GraphQL `lastEditedAt` and `editor`); `at` is null when never edited. */
export interface IssueEdit {
  at: string | null;
  by: string | null;
}

export interface IssueRecord {
  issue: ApiIssue;
  timeline: ApiTimelineEvent[];
  edit: IssueEdit;
}

export interface GateState {
  now: Date;
  paceRaw: string | undefined;
  pulls: ApiPull[];
  issues: IssueRecord[];
}

// ---------------------------------------------------------------------------------------------
// The decision
// ---------------------------------------------------------------------------------------------

export interface IssueVerdict {
  number: number;
  eligible: boolean;
  reason: string;
}

export interface Decision {
  run: boolean;
  /** Why, in plain words. */
  reason: string;
  issueNumber: number | null;
  pace: string;
  counted: {
    openPullRequests: number;
    openAgentPullRequests: number;
    oldestAgentPullRequestAgeDays: number | null;
    issuesLabelledReady: number;
    issuesEligible: number;
  };
  agentPullRequests: number[];
  /** Every open issue that carries agent-ready, oldest first, and why it can or cannot be built. */
  issues: IssueVerdict[];
  checkedAt: string;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const hasLabel = (item: Labelled, name: string) => item.labels.some((l) => same(l.name, name));
const DAY_MS = 86_400_000;

export function isAgentPull(pull: Pick<ApiPull, "user" | "labels">, config: GateConfig): boolean {
  const login = pull.user?.login ?? "";
  return (
    config.agentLogins.some((agent) => same(agent, login)) || hasLabel(pull, DEFAULTS.agentPrLabel)
  );
}

/** The labelling in force: the last time agent-ready was applied. Null when the timeline has none. */
function lastReadyLabelling(timeline: ApiTimelineEvent[]): ApiTimelineEvent | null {
  let last: ApiTimelineEvent | null = null;
  for (const event of timeline) {
    if (event.event === "labeled" && event.label && same(event.label.name, DEFAULTS.readyLabel)) {
      last = event;
    }
  }
  return last;
}

/** Someone other than the owner who changed the issue's title or text after the owner's label. */
function changedAfterLabel(record: IssueRecord, labelledAt: string, owner: string): string | null {
  const after = (at: string | null | undefined) =>
    at !== null && at !== undefined && Date.parse(at) > Date.parse(labelledAt);
  if (after(record.edit.at) && !same(record.edit.by ?? "", owner)) {
    return record.edit.by ?? "an account that no longer exists";
  }
  for (const event of record.timeline) {
    if (event.event !== "renamed" || !after(event.created_at)) continue;
    if (!same(event.actor?.login ?? "", owner)) return event.actor?.login ?? "an unknown account";
  }
  return null;
}

/** Open pull requests of this repository that mention the issue (GitHub's cross-references). */
export function referringPulls(
  timeline: ApiTimelineEvent[],
  openPulls: ApiPull[],
  repo: string,
): number[] {
  const open = new Set(openPulls.map((pull) => pull.number));
  const found = new Set<number>();
  for (const event of timeline) {
    const source = event.source?.issue;
    if (event.event !== "cross-referenced" || !source || source.pull_request === undefined)
      continue;
    // A cross-reference can come from another repository, where the same number is something else.
    if (!source.repository || !same(source.repository.full_name, repo)) continue;
    if (open.has(source.number)) found.add(source.number);
  }
  return [...found].sort((a, b) => a - b);
}

/**
 * The agent's pull request that was opened for the issue after the owner's label, or null. The
 * publish job makes the closing keywords of other issues harmless, so the one it leaves names the
 * issue the pull request was built for. Called when no open pull request refers to the issue: what
 * it finds was closed, or merged without closing the issue.
 */
function builtSince(record: IssueRecord, labelledAt: string, config: GateConfig): number | null {
  const closes = new RegExp(
    `\\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\\s*:?\\s+#${record.issue.number}\\b`,
    "i",
  );
  let last: number | null = null;
  for (const event of record.timeline) {
    const source = event.source?.issue;
    if (event.event !== "cross-referenced" || !source || source.pull_request === undefined)
      continue;
    if (!source.repository || !same(source.repository.full_name, config.repo)) continue;
    if (!(Date.parse(event.created_at ?? "") > Date.parse(labelledAt))) continue;
    if (!isAgentPull({ user: source.user ?? null, labels: source.labels ?? [] }, config)) continue;
    if (closes.test(source.body ?? "")) last = source.number;
  }
  return last;
}

function matchesTopic(issue: ApiIssue, topic: string): boolean {
  const needle = topic.toLowerCase();
  return (
    issue.title.toLowerCase().includes(needle) ||
    issue.labels.some((label) => label.name.toLowerCase().includes(needle))
  );
}

/** Why one labelled issue cannot be built, or null when it can. The first reason that applies. */
function refusal(
  record: IssueRecord,
  state: GateState,
  config: GateConfig,
  pace: Pace,
): string | null {
  const { issue, timeline } = record;
  const labelling = lastReadyLabelling(timeline);
  const by = labelling?.actor?.login;
  if (!labelling || !by || !labelling.created_at) {
    return `${DEFAULTS.readyLabel} is on the issue, but its history does not show who applied it: ignored`;
  }
  if (!same(by, config.owner)) {
    return `${DEFAULTS.readyLabel} was applied by ${by}, not by the owner (${config.owner}): ignored`;
  }
  if (hasLabel(issue, DEFAULTS.workingLabel)) {
    return `it carries ${DEFAULTS.workingLabel}: a run is already building it`;
  }
  if (hasLabel(issue, DEFAULTS.needsOwnerLabel)) {
    return `it carries ${DEFAULTS.needsOwnerLabel}: a run stopped on it, and the owner removes the label to let the agent try again`;
  }
  const reserved = DEFAULTS.reservedLabels.find((name) => hasLabel(issue, name));
  if (reserved) return `it carries "${reserved}", which is kept for people`;
  const claimedBy = issue.assignees
    .map((assignee) => assignee.login)
    .filter((login) => !config.agentLogins.some((agent) => same(agent, login)));
  if (claimedBy.length > 0) return `it is assigned to ${claimedBy.join(", ")}`;
  const editor = changedAfterLabel(record, labelling.created_at, config.owner);
  if (editor) {
    return `its title or text was changed by ${editor} after the owner applied ${DEFAULTS.readyLabel}: the owner has not seen this version`;
  }
  const pulls = referringPulls(timeline, state.pulls, config.repo);
  if (pulls.length > 0) {
    return `open pull request ${pulls.map((n) => `#${n}`).join(", ")} already refers to it`;
  }
  const built = builtSince(record, labelling.created_at, config);
  if (built !== null) {
    return `the agent's pull request #${built} for it is no longer open: the owner removes ${DEFAULTS.readyLabel} and applies it again to have it built anew`;
  }
  if (pace.kind === "sprint" && !matchesTopic(issue, pace.topic)) {
    return `neither its title nor its labels match the sprint topic ${JSON.stringify(pace.topic)}`;
  }
  return null;
}

/** A start time this far ahead is a clock that disagrees, not a sprint planned for later. */
const CLOCK_SLACK_MS = 5 * 60_000;

/** Why the pace forbids a run, or null when it allows one. */
function paceRefusal(pace: Pace, now: Date): string | null {
  if (pace.kind === "pause") return `Pace is pause${pace.note ? `: ${pace.note}` : ""}.`;
  if (pace.kind === "live") {
    return "Pace is live: the owner is working hands-on, so the Developer waits.";
  }
  if (pace.kind !== "sprint") return null;
  const sinceMs = now.getTime() - Date.parse(pace.from);
  if (sinceMs < -CLOCK_SLACK_MS) {
    return `The sprint has not started: AGENT_PACE says it starts at ${pace.from}, which is still to come.`;
  }
  const hours = sinceMs / 3_600_000;
  if (hours > DEFAULTS.sprintHours) {
    return `The sprint has ended: it started ${hours.toFixed(1)} hours ago (${pace.from}) and a sprint lasts ${DEFAULTS.sprintHours} hours. Set the pace again.`;
  }
  return null;
}

function paceText(pace: Pace): string {
  return pace.kind === "sprint" ? `sprint: ${pace.topic} from ${pace.from}` : pace.kind;
}

function byAge<T extends { created_at: string; number: number }>(a: T, b: T): number {
  return Date.parse(a.created_at) - Date.parse(b.created_at) || a.number - b.number;
}

/** The decision for one state of the repository. Pure: reads nothing. */
export function decide(state: GateState, config: GateConfig): Decision {
  const pace = parsePace(state.paceRaw);
  const agentPulls = state.pulls.filter((pull) => isAgentPull(pull, config)).sort(byAge);
  const oldest = agentPulls[0];
  const oldestAgeDays = oldest
    ? (state.now.getTime() - Date.parse(oldest.created_at)) / DAY_MS
    : null;

  const labelled = state.issues
    .filter((r) => r.issue.pull_request === undefined && hasLabel(r.issue, DEFAULTS.readyLabel))
    .sort((a, b) => byAge(a.issue, b.issue));
  const issues = labelled.map((record): IssueVerdict => {
    const reason = refusal(record, state, config, pace);
    return { number: record.issue.number, eligible: reason === null, reason: reason ?? "eligible" };
  });
  const eligible = issues.filter((verdict) => verdict.eligible);

  const result = (run: boolean, reason: string, issueNumber: number | null): Decision => ({
    run,
    reason,
    issueNumber,
    pace: paceText(pace),
    counted: {
      openPullRequests: state.pulls.length,
      openAgentPullRequests: agentPulls.length,
      oldestAgentPullRequestAgeDays:
        oldestAgeDays === null ? null : Math.round(oldestAgeDays * 10) / 10,
      issuesLabelledReady: labelled.length,
      issuesEligible: eligible.length,
    },
    agentPullRequests: agentPulls.map((pull) => pull.number),
    issues,
    checkedAt: state.now.toISOString(),
  });

  const paceReason = paceRefusal(pace, state.now);
  if (paceReason) return result(false, paceReason, null);
  if (agentPulls.length >= DEFAULTS.maxOpenAgentPrs) {
    const list = agentPulls.map((pull) => `#${pull.number}`).join(", ");
    return result(
      false,
      `${agentPulls.length} pull requests by the agent are open (${list}) and the limit is ${DEFAULTS.maxOpenAgentPrs}: they wait for the owner.`,
      null,
    );
  }
  if (oldest && oldestAgeDays !== null && oldestAgeDays > DEFAULTS.maxAgentPrAgeDays) {
    return result(
      false,
      `The agent's pull request #${oldest.number} has been open ${oldestAgeDays.toFixed(1)} days and the limit is ${DEFAULTS.maxAgentPrAgeDays}: nothing new until it is merged or closed.`,
      null,
    );
  }
  const pick = eligible[0];
  if (!pick) {
    const why =
      labelled.length === 0
        ? `no open issue carries ${DEFAULTS.readyLabel}`
        : `none of the ${labelled.length} open issues that carry ${DEFAULTS.readyLabel} can be built (see "issues")`;
    return result(false, `Nothing to build: ${why}.`, null);
  }
  return result(
    true,
    `Build issue #${pick.number}, the oldest of ${eligible.length} that can be built.`,
    pick.number,
  );
}

// ---------------------------------------------------------------------------------------------
// Reading GitHub
// ---------------------------------------------------------------------------------------------

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const API = "https://api.github.com";
const MAX_PAGES = 50;

export class GitHubReader {
  constructor(
    private readonly token: string,
    private readonly fetcher: Fetch = fetch,
  ) {}

  private async request(url: string, init: RequestInit, what: string): Promise<Response> {
    let response: Response;
    try {
      response = await this.fetcher(url, {
        ...init,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${this.token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "developer-gate",
        },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      throw new ReadError(
        `Could not read ${what}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!response.ok) throw new ReadError(`Could not read ${what}: HTTP ${response.status}`);
    return response;
  }

  /** Every page of a list. Throws on any page that fails or is not a list. */
  async list<T>(path: string, what: string): Promise<T[]> {
    const items: T[] = [];
    let url: string | null = `${API}${path}${path.includes("?") ? "&" : "?"}per_page=100`;
    for (let page = 1; url !== null; page += 1) {
      if (page > MAX_PAGES)
        throw new ReadError(`Could not read ${what}: more than ${MAX_PAGES} pages`);
      const response = await this.request(url, { method: "GET" }, what);
      const body: unknown = await response.json().catch(() => null);
      if (!Array.isArray(body))
        throw new ReadError(`Could not read ${what}: the answer is not a list`);
      items.push(...(body as T[]));
      const next = /<([^>]+)>;\s*rel="next"/.exec(response.headers.get("link") ?? "");
      url = next && next[1] !== undefined ? next[1] : null;
    }
    return items;
  }

  /** When and by whom the issue's text was last edited. REST does not say; GraphQL does. */
  async issueEdit(repo: string, number: number): Promise<IssueEdit> {
    const [owner, name] = repo.split("/");
    const query =
      "query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issue(number:$number){lastEditedAt editor{login}}}}";
    const what = `the last edit of issue #${number}`;
    const response = await this.request(
      `${API}/graphql`,
      { method: "POST", body: JSON.stringify({ query, variables: { owner, name, number } }) },
      what,
    );
    const body = (await response.json().catch(() => null)) as {
      errors?: unknown;
      data?: {
        repository?: {
          issue?: { lastEditedAt: string | null; editor: { login: string } | null } | null;
        } | null;
      };
    } | null;
    const issue = body?.data?.repository?.issue;
    if (!body || body.errors || !issue)
      throw new ReadError(`Could not read ${what}: GraphQL gave no issue`);
    return { at: issue.lastEditedAt, by: issue.editor?.login ?? null };
  }
}

/** Everything `decide` needs, read now. Throws ReadError when any read fails. */
export async function readState(
  reader: GitHubReader,
  config: GateConfig,
  input: { paceRaw: string | undefined; now: Date },
): Promise<GateState> {
  const { repo } = config;
  const pulls = await reader.list<ApiPull>(
    `/repos/${repo}/pulls?state=open`,
    "the open pull requests",
  );
  const labelled = await reader.list<ApiIssue>(
    `/repos/${repo}/issues?state=open&labels=${encodeURIComponent(DEFAULTS.readyLabel)}`,
    `the open issues labelled ${DEFAULTS.readyLabel}`,
  );
  const issues: IssueRecord[] = [];
  for (const issue of labelled) {
    if (issue.pull_request !== undefined) continue;
    const timeline = await reader.list<ApiTimelineEvent>(
      `/repos/${repo}/issues/${issue.number}/timeline`,
      `the history of issue #${issue.number}`,
    );
    issues.push({ issue, timeline, edit: await reader.issueEdit(repo, issue.number) });
  }
  return { now: input.now, paceRaw: input.paceRaw, pulls, issues };
}

// ---------------------------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------------------------

/** The lines for $GITHUB_OUTPUT. Every value is one line: numbers, logins and the owner's topic. */
export function outputLines(decision: Decision): string {
  const oneLine = (text: string) => text.replace(/[\r\n]+/g, " ");
  return [
    `run=${decision.run}`,
    `issue=${decision.issueNumber ?? ""}`,
    `reason=${oneLine(decision.reason)}`,
    `decision=${oneLine(JSON.stringify(decision))}`,
    "",
  ].join("\n");
}

export function configFrom(env: NodeJS.ProcessEnv, argv: readonly string[]): GateConfig {
  const flag = argv.indexOf("--repo");
  const repo = (flag >= 0 ? argv[flag + 1] : env.GITHUB_REPOSITORY) ?? "";
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new ReadError("No repository: pass --repo owner/name or set GITHUB_REPOSITORY.");
  }
  const logins = (env.AGENT_LOGINS ?? "")
    .split(",")
    .map((login) => login.trim())
    .filter((login) => login !== "");
  return {
    repo,
    owner: repo.slice(0, repo.indexOf("/")),
    agentLogins: logins.length > 0 ? logins : DEFAULTS.agentLogins,
  };
}

export async function main(
  env: NodeJS.ProcessEnv,
  argv: readonly string[],
  fetcher: Fetch = fetch,
): Promise<{ exitCode: 0 | 2; line: string; output: string }> {
  try {
    const config = configFrom(env, argv);
    const token = env.GITHUB_TOKEN || env.GH_TOKEN;
    if (!token) throw new ReadError("No token: set GITHUB_TOKEN or GH_TOKEN.");
    const reader = new GitHubReader(token, fetcher);
    const state = await readState(reader, config, { paceRaw: env.AGENT_PACE, now: new Date() });
    const decision = decide(state, config);
    return { exitCode: 0, line: JSON.stringify(decision), output: outputLines(decision) };
  } catch (error) {
    if (!(error instanceof ReadError)) throw error;
    const failed = { run: false, couldNotRead: true, reason: error.message, issueNumber: null };
    return {
      exitCode: 2,
      line: JSON.stringify(failed),
      output: `run=false\nissue=\nreason=${error.message.replace(/[\r\n]+/g, " ")}\n`,
    };
  }
}

if (require.main === module) {
  main(process.env, process.argv.slice(2))
    .then(({ exitCode, line, output }) => {
      console.log(line);
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
      process.exitCode = exitCode;
    })
    .catch((error: unknown) => {
      console.error(error);
      process.exitCode = 2;
    });
}
