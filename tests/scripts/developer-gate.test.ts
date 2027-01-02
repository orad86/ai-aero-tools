import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  configFrom,
  decide,
  GitHubReader,
  main,
  outputLines,
  parsePace,
  ReadError,
  referringPulls,
  type ApiIssue,
  type ApiPull,
  type ApiTimelineEvent,
  type Fetch,
  type GateConfig,
  type GateState,
  type IssueEdit,
  type IssueRecord,
} from "../../scripts/developer-gate";

// Answers of the GitHub REST API for orad86/ai-aero-tools, read on 2027-01-01 with `gh api` and cut
// down with jq to the fields the gate uses:
//   pulls-open.json    GET /repos/{repo}/pulls?state=open             (7 open pull requests)
//   issues-open.json   GET /repos/{repo}/issues?state=open            (17 issues and the same 7 pull requests)
//   timeline-117.json  GET /repos/{repo}/issues/117/timeline          (mentioned by open pull request 120)
//   timeline-87.json   GET /repos/{repo}/issues/87/timeline           (labelled by the owner; mentioned by
//                      closed pull request 89 and open pull request 94), less two cross-references
//                      that came from a private repository
//   timeline-129.json  GET /repos/{repo}/issues/129/timeline, read on 2027-01-02: labelled agent-ready
//                      by the owner, built by the agent (pull request 137, whose text is kept), merged
// No issue carried agent-ready on the first day, so no real answer shows that label. The tests add it to
// the real issues, and build its "labeled" event from the real one in timeline-87.json.
const fixture = <T>(name: string): T =>
  JSON.parse(readFileSync(join(__dirname, "../fixtures/developer-gate", name), "utf8")) as T;
const PULLS = fixture<ApiPull[]>("pulls-open.json");
const ISSUES = fixture<ApiIssue[]>("issues-open.json");
const TIMELINE_117 = fixture<ApiTimelineEvent[]>("timeline-117.json");
const TIMELINE_87 = fixture<ApiTimelineEvent[]>("timeline-87.json");
const TIMELINE_129 = fixture<ApiTimelineEvent[]>("timeline-129.json");

const REPO = "orad86/ai-aero-tools";
const OWNER = "orad86";
const CONFIG: GateConfig = { repo: REPO, owner: OWNER, agentLogins: ["claude[bot]"] };
const NOW = new Date("2027-01-02T12:00:00Z");
const LABELLED_AT = "2027-01-01T09:00:00Z";
const NEVER_EDITED: IssueEdit = { at: null, by: null };

function issue(number: number, change: Partial<ApiIssue> = {}): ApiIssue {
  const found = ISSUES.find((candidate) => candidate.number === number);
  if (!found) throw new Error(`No issue ${number} in the fixture`);
  return { ...found, ...change };
}

function pull(number: number, change: Partial<ApiPull> = {}): ApiPull {
  const found = PULLS.find((candidate) => candidate.number === number);
  if (!found) throw new Error(`No pull request ${number} in the fixture`);
  return { ...found, ...change };
}

/** A real "labeled" event of issue 87, as it would read for another label, account or time. */
function labelEvent(event: string, by: string, at = LABELLED_AT, name = "agent-ready") {
  const real = TIMELINE_87.find((candidate) => candidate.event === "labeled");
  if (!real) throw new Error("No labeled event in the fixture");
  return { ...real, event, created_at: at, actor: { ...real.actor, login: by }, label: { name } };
}
const labelled = (by: string, at?: string) => labelEvent("labeled", by, at);

/** A real issue with agent-ready on it, applied by the owner unless the timeline says otherwise. */
function ready(
  number: number,
  options: { issue?: Partial<ApiIssue>; timeline?: ApiTimelineEvent[]; edit?: IssueEdit } = {},
): IssueRecord {
  const base = issue(number);
  return {
    issue: { ...base, labels: [...base.labels, { name: "agent-ready" }], ...options.issue },
    timeline: options.timeline ?? [labelled(OWNER)],
    edit: options.edit ?? NEVER_EDITED,
  };
}

function state(change: Partial<GateState> = {}): GateState {
  return {
    now: NOW,
    paceRaw: "normal",
    pulls: PULLS,
    issues: [ready(115)],
    ...change,
  };
}

const agentPull = (number: number, createdAt: string): ApiPull =>
  pull(number, { user: { login: "claude[bot]" }, created_at: createdAt });

describe("parsePace", () => {
  it("reads the four paces, whatever the case and spacing", () => {
    expect(parsePace("pause").kind).toBe("pause");
    expect(parsePace(" Normal ").kind).toBe("normal");
    expect(parsePace("LIVE").kind).toBe("live");
    expect(parsePace("Sprint: Routing data from 2027-01-02T09:00Z")).toEqual({
      kind: "sprint",
      topic: "Routing data",
      from: "2027-01-02T09:00Z",
      note: null,
    });
  });

  it("takes the last 'from' for the start, so a topic may hold the word", () => {
    expect(parsePace("sprint: routes from Israel from 2027-01-02T09:00:30+02:00")).toMatchObject({
      topic: "routes from Israel",
      from: "2027-01-02T09:00:30+02:00",
    });
  });

  it("takes an unset, empty or unknown value for pause, and says why", () => {
    expect(parsePace(undefined)).toEqual({
      kind: "pause",
      note: "the repository variable AGENT_PACE is not set",
    });
    expect(parsePace("  ").kind).toBe("pause");
    expect(parsePace("fast").kind).toBe("pause");
    expect(parsePace("fast").note).toMatch(/"fast", which is not pause, normal, live/);
    expect(parsePace("normal please").kind).toBe("pause");
  });

  it.each([
    "sprint:",
    "sprint: routing",
    "sprint: routing from tomorrow",
    "sprint: routing from 2027-01-02",
    "sprint: routing from 2027-01-02T09:00",
    "sprint: routing from 2027-13-45T09:00Z",
    "sprint: from 2027-01-02T09:00Z",
  ])("takes %j for pause: a sprint needs a topic and a start time with its zone", (value) => {
    const pace = parsePace(value);
    expect(pace.kind).toBe("pause");
    expect(pace.note).toMatch(
      /a sprint needs a topic and its start time, as in "sprint: <topic> from/,
    );
  });
});

describe("decide: pace", () => {
  it("runs at normal pace when an issue can be built", () => {
    const decision = decide(state(), CONFIG);
    expect(decision).toMatchObject({ run: true, issueNumber: 115, pace: "normal" });
    expect(decision.reason).toBe("Build issue #115, the oldest of 1 that can be built.");
  });

  it.each([
    [undefined, /^Pace is pause: the repository variable AGENT_PACE is not set\.$/],
    ["", /^Pace is pause: the repository variable AGENT_PACE is not set\.$/],
    ["pause", /^Pace is pause\.$/],
    ["live", /^Pace is live: the owner is working hands-on/],
    ["turbo", /^Pace is pause: AGENT_PACE is "turbo"/],
  ])("does not run when AGENT_PACE is %j", (paceRaw, reason) => {
    const decision = decide(state({ paceRaw }), CONFIG);
    expect(decision.run).toBe(false);
    expect(decision.issueNumber).toBeNull();
    expect(decision.reason).toMatch(reason);
  });

  it("still reports what it counted when it does not run", () => {
    const decision = decide(state({ paceRaw: "pause" }), CONFIG);
    expect(decision.counted).toEqual({
      openPullRequests: 7,
      openAgentPullRequests: 0,
      oldestAgentPullRequestAgeDays: null,
      issuesLabelledReady: 1,
      issuesEligible: 1,
    });
    expect(decision.checkedAt).toBe("2027-01-02T12:00:00.000Z");
  });
});

describe("decide: who applied agent-ready", () => {
  it("ignores and reports a label applied by anyone but the owner", () => {
    const decision = decide(
      state({ issues: [ready(115, { timeline: [labelled("drex11137-bot")] })] }),
      CONFIG,
    );
    expect(decision.run).toBe(false);
    expect(decision.issues).toEqual([
      {
        number: 115,
        eligible: false,
        reason: "agent-ready was applied by drex11137-bot, not by the owner (orad86): ignored",
      },
    ]);
    expect(decision.counted).toMatchObject({ issuesLabelledReady: 1, issuesEligible: 0 });
    expect(decision.reason).toMatch(/^Nothing to build: none of the 1 open issues that carry/);
  });

  it("ignores a label whose history shows nobody applying it", () => {
    // The real timeline of 117 holds no "labeled" event at all.
    const decision = decide(state({ issues: [ready(117, { timeline: [] })] }), CONFIG);
    expect(decision.issues[0]).toMatchObject({ eligible: false });
    expect(decision.issues[0]?.reason).toMatch(/does not show who applied it: ignored/);
  });

  it("goes by the labelling in force: the last one", () => {
    const removed = labelEvent("unlabeled", OWNER, "2027-01-01T10:00:00Z");
    const ownerLast = [labelled("someone", "2027-01-01T08:00:00Z"), removed, labelled(OWNER)];
    const otherLast = [labelled(OWNER), removed, labelled("someone", "2027-01-01T11:00:00Z")];
    expect(
      decide(state({ issues: [ready(115, { timeline: ownerLast })] }), CONFIG).issueNumber,
    ).toBe(115);
    expect(decide(state({ issues: [ready(115, { timeline: otherLast })] }), CONFIG).run).toBe(
      false,
    );
  });

  it("does not take the owner's other labels for agent-ready", () => {
    // Issue 87's real history: the owner applied "help wanted" and "good first issue" only.
    const record = ready(115, { timeline: TIMELINE_87 });
    expect(decide(state({ issues: [record] }), CONFIG).issues[0]?.reason).toMatch(
      /does not show who applied it/,
    );
  });
});

describe("decide: the agent's open pull requests", () => {
  const recent = "2027-01-01T12:00:00Z";

  it("counts none among the real open pull requests (the owner's, Dependabot's, a contributor's)", () => {
    expect(decide(state(), CONFIG).counted.openAgentPullRequests).toBe(0);
  });

  it("runs while one is open and stops at two", () => {
    const one = [agentPull(118, recent), pull(104)];
    const two = [agentPull(118, recent), agentPull(120, recent), pull(104)];
    expect(decide(state({ pulls: one }), CONFIG)).toMatchObject({
      run: true,
      agentPullRequests: [118],
    });
    const stopped = decide(state({ pulls: two }), CONFIG);
    expect(stopped.run).toBe(false);
    expect(stopped.reason).toBe(
      "2 pull requests by the agent are open (#118, #120) and the limit is 2: they wait for the owner.",
    );
    expect(stopped.counted.openAgentPullRequests).toBe(2);
  });

  it("counts a pull request labelled agent, whoever opened it", () => {
    const byLabel = pull(118, { labels: [{ name: "agent" }], created_at: recent });
    const decision = decide(state({ pulls: [byLabel, agentPull(120, recent)] }), CONFIG);
    expect(decision.run).toBe(false);
    expect(decision.agentPullRequests).toEqual([118, 120]);
  });

  it("takes the agent's accounts from the configuration", () => {
    const config = { ...CONFIG, agentLogins: ["dependabot[bot]"] };
    // The real list holds four open pull requests by dependabot[bot].
    expect(decide(state(), config).agentPullRequests).toEqual([13, 14, 45, 104]);
    expect(decide(state(), config).run).toBe(false);
  });

  it("stops when the oldest is more than five days old, and not at five days", () => {
    const atLimit = [agentPull(118, "2026-12-28T12:00:00Z")];
    const over = [agentPull(118, "2026-12-28T11:59:00Z")];
    expect(decide(state({ pulls: atLimit }), CONFIG)).toMatchObject({
      run: true,
      counted: { oldestAgentPullRequestAgeDays: 5 },
    });
    const stopped = decide(state({ pulls: over }), CONFIG);
    expect(stopped.run).toBe(false);
    expect(stopped.reason).toMatch(/^The agent's pull request #118 has been open 5\.0 days/);
  });

  it("measures the age of the oldest, not of the newest", () => {
    const pulls = [agentPull(120, recent), agentPull(118, "2026-12-20T00:00:00Z")];
    const config = { ...CONFIG, agentLogins: ["claude[bot]"] };
    // Two open is also over the limit of two, so test the age with one old and one of another account.
    const oneOld = [pull(120), agentPull(118, "2026-12-20T00:00:00Z")];
    expect(decide(state({ pulls: oneOld }), config).reason).toMatch(
      /#118 has been open 13\.5 days/,
    );
    expect(decide(state({ pulls }), config).counted.oldestAgentPullRequestAgeDays).toBe(13.5);
  });
});

describe("decide: issues that are never picked", () => {
  const reasonFor = (record: IssueRecord, change: Partial<GateState> = {}) => {
    const decision = decide(state({ issues: [record], ...change }), CONFIG);
    expect(decision.run).toBe(false);
    return decision.issues[0]?.reason;
  };

  it("refuses an issue an open pull request refers to (real: 117 and pull request 120)", () => {
    const record = ready(117, { timeline: [labelled(OWNER), ...TIMELINE_117] });
    expect(reasonFor(record)).toBe("open pull request #120 already refers to it");
    // The same history once pull request 120 is merged or closed.
    const closed = PULLS.filter((candidate) => candidate.number !== 120);
    expect(decide(state({ issues: [record], pulls: closed }), CONFIG).issueNumber).toBe(117);
  });

  describe("an issue the agent already built (real history of 129, built as pull request 137)", () => {
    const record = (timeline: ApiTimelineEvent[], number = 129) =>
      ready(115, { issue: { number }, timeline });
    const built = TIMELINE_129.find((event) => event.source?.issue?.number === 137);
    const source = built?.source?.issue;
    if (!built || !source) throw new Error("Pull request 137 is not in the fixture");

    it("is not built again once that pull request is closed: that takes a new label", () => {
      expect(reasonFor(record(TIMELINE_129))).toBe(
        "the agent's pull request #137 for it is no longer open: the owner removes agent-ready and applies it again to have it built anew",
      );
      const again = [...TIMELINE_129, labelled(OWNER, "2027-01-02T08:00:00Z")];
      expect(decide(state({ issues: [record(again)] }), CONFIG).run).toBe(true);
    });

    it("says that the pull request is open while it is", () => {
      const open = [...PULLS, pull(120, { number: 137, user: { login: "claude[bot]" } })];
      expect(reasonFor(record(TIMELINE_129), { pulls: open })).toBe(
        "open pull request #137 already refers to it",
      );
    });

    it("may be built after a closed pull request of a person, or one for another issue", () => {
      const without = TIMELINE_129.filter((event) => event !== built);
      const other = (change: Partial<typeof source>) => [
        ...without,
        { ...built, source: { issue: { ...source, ...change } } },
      ];
      const runs = (timeline: ApiTimelineEvent[]) =>
        decide(state({ issues: [record(timeline)] }), CONFIG).run;
      // The owner's pull requests 134 and 139 mention the issue too, and are closed.
      expect(runs(without)).toBe(true);
      expect(runs(other({ user: { login: OWNER }, labels: [] }))).toBe(true);
      expect(runs(other({ body: "Closes #1290. Found while building #129." }))).toBe(true);
      expect(runs(other({ repository: { full_name: "someone/else" } }))).toBe(true);
      expect(runs(other({ user: { login: OWNER } }))).toBe(false); // it carries the label agent
    });
  });

  it("refuses an issue that carries agent-working", () => {
    const record = ready(115, {
      issue: { labels: [{ name: "agent-ready" }, { name: "Agent-Working" }] },
    });
    expect(reasonFor(record)).toBe("it carries agent-working: a run is already building it");
  });

  it("refuses an issue that carries needs-owner, until the owner removes the label", () => {
    const stopped = ready(115, {
      issue: { labels: [{ name: "agent-ready" }, { name: "needs-owner" }] },
    });
    expect(reasonFor(stopped)).toBe(
      "it carries needs-owner: a run stopped on it, and the owner removes the label to let the agent try again",
    );
    expect(decide(state({ issues: [ready(115)] }), CONFIG).issueNumber).toBe(115);
  });

  it("refuses an issue kept for people (real: 87 carries both labels)", () => {
    expect(reasonFor(ready(87))).toBe('it carries "good first issue", which is kept for people');
    const helpWanted = ready(115, {
      issue: { labels: [{ name: "agent-ready" }, { name: "help wanted" }] },
    });
    expect(reasonFor(helpWanted)).toBe('it carries "help wanted", which is kept for people');
  });

  it("refuses an issue assigned to a person, and not one assigned to the agent", () => {
    const claimed = ready(115, { issue: { assignees: [{ login: "a-contributor" }] } });
    expect(reasonFor(claimed)).toBe("it is assigned to a-contributor");
    const own = ready(115, { issue: { assignees: [{ login: "claude[bot]" }] } });
    expect(decide(state({ issues: [own] }), CONFIG).issueNumber).toBe(115);
  });

  it("refuses an issue whose text someone else changed after the owner's label", () => {
    const after = "2027-01-01T09:30:00Z";
    const before = "2027-01-01T08:30:00Z";
    expect(reasonFor(ready(115, { edit: { at: after, by: "a-contributor" } }))).toBe(
      "its title or text was changed by a-contributor after the owner applied agent-ready: the owner has not seen this version",
    );
    expect(reasonFor(ready(115, { edit: { at: after, by: null } }))).toMatch(/no longer exists/);
    const fine = [
      ready(115, { edit: { at: before, by: "a-contributor" } }),
      ready(115, { edit: { at: after, by: OWNER } }),
    ];
    for (const record of fine) {
      expect(decide(state({ issues: [record] }), CONFIG).issueNumber).toBe(115);
    }
  });

  it("refuses an issue someone else renamed after the owner's label", () => {
    const renamed = (by: string, at: string): ApiTimelineEvent => ({
      event: "renamed",
      created_at: at,
      actor: { login: by },
    });
    const late = ready(115, {
      timeline: [labelled(OWNER), renamed("a-contributor", "2027-01-01T10:00:00Z")],
    });
    expect(reasonFor(late)).toMatch(/changed by a-contributor after the owner applied/);
    const early = ready(115, {
      timeline: [renamed("a-contributor", "2027-01-01T08:00:00Z"), labelled(OWNER)],
    });
    expect(decide(state({ issues: [early] }), CONFIG).issueNumber).toBe(115);
  });

  it("ignores a pull request that carries agent-ready: the issues list returns those too", () => {
    const aPull = ready(118);
    expect(aPull.issue.pull_request).toBeDefined();
    const decision = decide(state({ issues: [aPull] }), CONFIG);
    expect(decision).toMatchObject({ run: false, issues: [] });
    expect(decision.reason).toBe("Nothing to build: no open issue carries agent-ready.");
  });
});

describe("referringPulls", () => {
  it("finds the open pull request and leaves out the closed one (real history of 87)", () => {
    // Pull request 89 is closed and 94 is open; both mention issue 87.
    expect(referringPulls(TIMELINE_87, PULLS, REPO)).toEqual([94]);
  });

  it("leaves out a mention from another repository, where the number means something else", () => {
    const elsewhere: ApiTimelineEvent = {
      event: "cross-referenced",
      source: {
        issue: { number: 94, pull_request: {}, repository: { full_name: "someone/else" } },
      },
    };
    expect(referringPulls([elsewhere], PULLS, REPO)).toEqual([]);
    expect(
      referringPulls(
        [{ ...elsewhere, source: { issue: { number: 94, pull_request: {} } } }],
        PULLS,
        REPO,
      ),
    ).toEqual([]);
  });

  it("leaves out a mention from an issue that has the number of an open pull request", () => {
    const fromIssue: ApiTimelineEvent = {
      event: "cross-referenced",
      source: { issue: { number: 94, repository: { full_name: REPO } } },
    };
    expect(referringPulls([fromIssue], PULLS, REPO)).toEqual([]);
  });
});

describe("decide: which issue", () => {
  it("picks the oldest that can be built, and lists every labelled issue with its reason", () => {
    const issues = [ready(117), ready(36), ready(87), ready(115)];
    const decision = decide(state({ issues }), CONFIG);
    expect(decision).toMatchObject({ run: true, issueNumber: 36 });
    expect(decision.reason).toBe("Build issue #36, the oldest of 3 that can be built.");
    expect(decision.issues.map((verdict) => [verdict.number, verdict.eligible])).toEqual([
      [36, true],
      [87, false],
      [115, true],
      [117, true],
    ]);
  });

  it("passes over an older issue that cannot be built", () => {
    const issues = [
      ready(36, { issue: { assignees: [{ login: "a-contributor" }] } }),
      ready(117),
      ready(115),
    ];
    expect(decide(state({ issues }), CONFIG).issueNumber).toBe(115);
  });

  it("does not run when no issue carries the label", () => {
    const decision = decide(state({ issues: [] }), CONFIG);
    expect(decision).toMatchObject({ run: false, issueNumber: null });
    expect(decision.reason).toBe("Nothing to build: no open issue carries agent-ready.");
  });
});

describe("decide: sprint", () => {
  // NOW is 2027-01-02T12:00:00Z.
  const sprint = (topic: string, from = "2027-01-02T00:00Z", change: Partial<GateState> = {}) =>
    state({
      paceRaw: `sprint: ${topic} from ${from}`,
      issues: [ready(36), ready(115), ready(117)],
      ...change,
    });

  it("builds only issues whose title matches the topic", () => {
    // 36 is the oldest, but only 117's title says "reference flights".
    const decision = decide(sprint("Reference Flights"), CONFIG);
    expect(decision).toMatchObject({
      run: true,
      issueNumber: 117,
      pace: "sprint: Reference Flights from 2027-01-02T00:00Z",
    });
    expect(decision.issues[0]).toEqual({
      number: 36,
      eligible: false,
      reason: 'neither its title nor its labels match the sprint topic "Reference Flights"',
    });
  });

  it("builds an issue whose label matches the topic", () => {
    const byLabel = ready(115, {
      issue: { labels: [{ name: "agent-ready" }, { name: "Navigation" }] },
    });
    const issues = [ready(36), byLabel];
    expect(decide(sprint("navigation", undefined, { issues }), CONFIG).issueNumber).toBe(115);
  });

  it("does not run when nothing matches the topic", () => {
    expect(decide(sprint("weather charts"), CONFIG)).toMatchObject({
      run: false,
      issueNumber: null,
    });
  });

  it("ends 24 hours after its start", () => {
    const lastMinute = decide(sprint("scoreboard", "2027-01-01T12:00Z"), CONFIG);
    expect(lastMinute).toMatchObject({ run: true, issueNumber: 115 });
    const ended = decide(sprint("scoreboard", "2027-01-01T11:59Z"), CONFIG);
    expect(ended.run).toBe(false);
    expect(ended.reason).toMatch(/^The sprint has ended: it started 24\.0 hours ago/);
    // The same instant written with a zone: 13:59 at +02:00 is 11:59 UTC.
    expect(decide(sprint("scoreboard", "2027-01-01T13:59+02:00"), CONFIG).run).toBe(false);
  });

  it("does not run on a start time that is still to come, beyond five minutes of clock error", () => {
    expect(decide(sprint("scoreboard", "2027-01-02T12:04Z"), CONFIG).run).toBe(true);
    const early = decide(sprint("scoreboard", "2027-01-03T09:00Z"), CONFIG);
    expect(early.run).toBe(false);
    expect(early.reason).toMatch(/^The sprint has not started/);
  });

  it("does not run on a sprint without a start time", () => {
    const decision = decide(state({ paceRaw: "sprint: scoreboard" }), CONFIG);
    expect(decision).toMatchObject({ run: false, pace: "pause" });
    expect(decision.reason).toMatch(
      /^Pace is pause: AGENT_PACE is "sprint: scoreboard": a sprint needs/,
    );
  });
});

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

type Route = { status?: number; body: unknown; link?: string };

/** A GitHub that answers from a table of "METHOD path" and records what was asked. */
function github(routes: Record<string, Route | Error>): { fetcher: Fetch; asked: string[] } {
  const asked: string[] = [];
  const fetcher: Fetch = async (url, init) => {
    const key = `${init.method ?? "GET"} ${url.replace("https://api.github.com", "")}`;
    asked.push(key);
    const route = routes[key];
    if (route === undefined) throw new Error(`The test has no answer for ${key}`);
    if (route instanceof Error) throw route;
    const headers = new Headers(route.link ? { link: route.link } : {});
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200, headers });
  };
  return { fetcher, asked };
}

const PULLS_URL = `GET /repos/${REPO}/pulls?state=open&per_page=100`;
const ISSUES_URL = `GET /repos/${REPO}/issues?state=open&labels=agent-ready&per_page=100`;
const TIMELINE_URL = (number: number) =>
  `GET /repos/${REPO}/issues/${number}/timeline?per_page=100`;
// The answer GitHub's GraphQL API gave for issue 117 on 2027-01-01.
const EDIT_ANSWER = { data: { repository: { issue: { lastEditedAt: null, editor: null } } } };

/** The repository as it would answer with agent-ready on issues 115 and 117 and on pull request 118. */
function routes(change: Record<string, Route | Error> = {}): Record<string, Route | Error> {
  return {
    [PULLS_URL]: { body: PULLS },
    [ISSUES_URL]: { body: [ready(118).issue, ready(117).issue, ready(115).issue] },
    [TIMELINE_URL(115)]: { body: [labelled(OWNER)] },
    [TIMELINE_URL(117)]: { body: [labelled(OWNER), ...TIMELINE_117] },
    "POST /graphql": { body: EDIT_ANSWER },
    ...change,
  };
}

const ENV = { GITHUB_REPOSITORY: REPO, GITHUB_TOKEN: "test-token", AGENT_PACE: "normal" };

describe("GitHubReader.list", () => {
  const page2 = `https://api.github.com/repos/${REPO}/pulls?state=open&per_page=100&page=2`;
  const first: Route = {
    body: PULLS.slice(0, 4),
    link: `<${page2}>; rel="next", <${page2}>; rel="last"`,
  };
  const second = `GET /repos/${REPO}/pulls?state=open&per_page=100&page=2`;
  const read = (table: Record<string, Route | Error>) =>
    new GitHubReader("t", github(table).fetcher).list<ApiPull>(
      `/repos/${REPO}/pulls?state=open`,
      "the open pull requests",
    );

  it("follows every page", async () => {
    const pulls = await read({ [PULLS_URL]: first, [second]: { body: PULLS.slice(4) } });
    expect(pulls.map((one) => one.number)).toEqual(PULLS.map((one) => one.number));
  });

  it("fails when a later page fails: half a list is not a list", async () => {
    await expect(read({ [PULLS_URL]: first, [second]: { status: 502, body: {} } })).rejects.toThrow(
      "Could not read the open pull requests: HTTP 502",
    );
  });

  it("fails when the answer is not a list or the network fails", async () => {
    await expect(read({ [PULLS_URL]: { body: { message: "ok" } } })).rejects.toThrow(ReadError);
    await expect(read({ [PULLS_URL]: new Error("getaddrinfo ENOTFOUND") })).rejects.toThrow(
      "Could not read the open pull requests: getaddrinfo ENOTFOUND",
    );
  });
});

describe("GitHubReader.list: a list that never ends", () => {
  it("fails after 50 pages instead of reading for ever or cutting the list", async () => {
    let calls = 0;
    const endless: Fetch = async (url) => {
      calls += 1;
      return new Response("[]", { headers: { link: `<${url}>; rel="next"` } });
    };
    const reading = new GitHubReader("t", endless).list(
      "/repos/a/b/pulls",
      "the open pull requests",
    );
    await expect(reading).rejects.toThrow(
      "Could not read the open pull requests: more than 50 pages",
    );
    expect(calls).toBe(50);
  });
});

describe("main", () => {
  it("reads the pull requests, the labelled issues and each issue's history, then decides", async () => {
    const { fetcher, asked } = github(routes());
    const result = await main(ENV, [], fetcher);
    expect(result.exitCode).toBe(0);
    expect(asked).toEqual([
      PULLS_URL,
      ISSUES_URL,
      TIMELINE_URL(117),
      "POST /graphql",
      TIMELINE_URL(115),
      "POST /graphql",
    ]);
    const decision = JSON.parse(result.line);
    expect(decision).toMatchObject({
      run: true,
      issueNumber: 115,
      counted: {
        openPullRequests: 7,
        openAgentPullRequests: 0,
        issuesLabelledReady: 2,
        issuesEligible: 1,
      },
    });
    expect(decision.issues[1]).toMatchObject({ number: 117, eligible: false });
    expect(result.output).toContain("run=true\nissue=115\nreason=Build issue #115");
  });

  it("exits 0 and does not run when the pace is not set, with the numbers it counted", async () => {
    const result = await main({ ...ENV, AGENT_PACE: undefined }, [], github(routes()).fetcher);
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.line)).toMatchObject({
      run: false,
      issueNumber: null,
      pace: "pause",
      reason: "Pace is pause: the repository variable AGENT_PACE is not set.",
      counted: { openPullRequests: 7, issuesLabelledReady: 2 },
    });
    expect(result.output).toContain("run=false\nissue=\nreason=Pace is pause");
  });

  it.each([
    ["the pull requests", PULLS_URL, "Could not read the open pull requests: HTTP 403"],
    [
      "the labelled issues",
      ISSUES_URL,
      "Could not read the open issues labelled agent-ready: HTTP 403",
    ],
    ["an issue's history", TIMELINE_URL(115), "Could not read the history of issue #115: HTTP 403"],
    [
      "an issue's last edit",
      "POST /graphql",
      "Could not read the last edit of issue #117: HTTP 403",
    ],
  ])(
    "exits 2 when it cannot read %s, and never takes that for an empty list",
    async (_, url, reason) => {
      const result = await main(
        ENV,
        [],
        github(routes({ [url]: { status: 403, body: {} } })).fetcher,
      );
      expect(result.exitCode).toBe(2);
      expect(JSON.parse(result.line)).toEqual({
        run: false,
        couldNotRead: true,
        reason,
        issueNumber: null,
      });
      expect(result.output).toBe(`run=false\nissue=\nreason=${reason}\n`);
    },
  );

  it("exits 2 when GraphQL answers 200 with errors, with or without data beside them", async () => {
    const errors = [{ message: "Resource not accessible by integration" }];
    for (const body of [
      { errors, data: null },
      { errors, ...EDIT_ANSWER },
    ]) {
      const result = await main(ENV, [], github(routes({ "POST /graphql": { body } })).fetcher);
      expect(result.exitCode).toBe(2);
      expect(JSON.parse(result.line).reason).toMatch(/GraphQL gave no issue/);
    }
  });

  it("exits 2 without a token or a repository, before asking anything", async () => {
    const { fetcher, asked } = github(routes());
    expect((await main({ ...ENV, GITHUB_TOKEN: "" }, [], fetcher)).exitCode).toBe(2);
    expect((await main({ ...ENV, GITHUB_REPOSITORY: undefined }, [], fetcher)).exitCode).toBe(2);
    expect(asked).toEqual([]);
  });

  it("reads a sprint from the variable alone: the token cannot read when it was set", async () => {
    const from = new Date(Date.now() - 3_600_000).toISOString();
    const { fetcher, asked } = github(routes());
    const result = await main(
      { ...ENV, AGENT_PACE: `sprint: scoreboard from ${from}` },
      [],
      fetcher,
    );
    expect(JSON.parse(result.line)).toMatchObject({ run: true, issueNumber: 115 });
    expect(asked.filter((url) => url.includes("/actions/variables"))).toEqual([]);
  });
});

describe("configFrom and outputLines", () => {
  it("takes the repository from --repo before the environment, and its owner from the name", () => {
    expect(configFrom({ GITHUB_REPOSITORY: "a/b" }, ["--repo", "orad86/ai-aero-tools"])).toEqual({
      repo: REPO,
      owner: OWNER,
      agentLogins: ["claude[bot]"],
    });
    expect(() => configFrom({}, [])).toThrow(ReadError);
    expect(() => configFrom({ GITHUB_REPOSITORY: "not a repo" }, [])).toThrow(ReadError);
  });

  it("takes the agent's accounts from AGENT_LOGINS", () => {
    const config = configFrom(
      { GITHUB_REPOSITORY: REPO, AGENT_LOGINS: " claude[bot], my-app[bot] ," },
      [],
    );
    expect(config.agentLogins).toEqual(["claude[bot]", "my-app[bot]"]);
    expect(configFrom({ GITHUB_REPOSITORY: REPO, AGENT_LOGINS: " " }, []).agentLogins).toEqual([
      "claude[bot]",
    ]);
  });

  it("writes one line per output", () => {
    const decision = decide(state({ paceRaw: "sprint: two\nlines" }), CONFIG);
    const lines = outputLines(decision).split("\n");
    expect(lines).toHaveLength(5);
    expect(lines.slice(0, 2)).toEqual(["run=false", "issue="]);
    expect(lines[3]).toMatch(/^decision=\{"run":false,/);
    expect(JSON.parse((lines[3] ?? "").slice("decision=".length))).toEqual(decision);
  });
});
