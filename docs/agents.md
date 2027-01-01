# The AI agents

Part of the work on this project is done by AI agents that run in GitHub Actions. They are not hidden: an agent's pull request says it was written by one, and the maintainer reviews and merges every one of them. This page is for the maintainer, who gives the agents their work, and for anyone who wants to know what they may do.

| Agent     | What it does                                                              | State                                                                   |
| --------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Reviewer  | Comments on pull requests. Advice only: it does not approve or block.     | Running: [claude-review.yml](../.github/workflows/claude-review.yml)    |
| Developer | Builds one issue the maintainer handed to it, and opens one pull request. | Gate and role only: [developer.yml](../.github/workflows/developer.yml) |

The Developer does not build anything yet. What exists is its gate, a script with no model that decides whether a run may start, and its standing instructions, [.github/agents/developer.md](../.github/agents/developer.md). The job that runs the model is added once the Claude GitHub App is installed on the repository.

Agents never take an issue labelled `good first issue` or `help wanted`, and never one a person is assigned to. Those are for people.

## Setting the pace

One repository variable, `AGENT_PACE`, says how hard the Developer works. Only someone who administers the repository can set it.

```bash
gh variable set AGENT_PACE --body normal
gh variable set AGENT_PACE --body "sprint: routing from $(date -u +%Y-%m-%dT%H:%MZ)"
gh variable set AGENT_PACE --body live
gh variable set AGENT_PACE --body pause
gh variable get AGENT_PACE
```

| Value                         | Meaning                                                                                            |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| `pause`                       | The Developer does not run.                                                                        |
| `normal`                      | It builds the oldest issue handed to it.                                                           |
| `sprint: <topic> from <time>` | It builds only issues whose title or labels contain the topic, for 24 hours from the time written. |
| `live`                        | The maintainer is working hands-on, so the Developer does not run.                                 |

A variable that is not set, or holds anything else, means `pause`. When a sprint ends the Developer stops: set the pace again.

A sprint carries its start time, in UTC or with its offset (`2027-01-02T09:00Z`, `2027-01-02T11:00+02:00`), because the token a workflow gets cannot read when a variable was set. The command above writes the current time. A sprint without a start time, or with one the gate cannot read, means `pause`, and one that starts later does not run until then.

## Handing an issue to the Developer

1. Write the issue so that it can be built without a question: what to build, what is out of scope, and when it is done.
2. Apply the label `agent-ready` yourself: `gh issue edit <number> --add-label agent-ready`.

The label is the order. It counts only when the repository's owner applied it: the gate reads who applied it from the issue's history. To take an issue back, remove the label.

Two more labels belong to the agents. `agent-working` marks an issue a run is building. `agent` marks a pull request as an agent's, whichever account opened it. The build job will apply both; until it exists, nothing does.

## What the gate refuses, and why

The gate is [scripts/developer-gate.ts](../scripts/developer-gate.ts). It runs before any model is called, so a refusal costs nothing.

It does not start a run when:

| Condition                                                     | Why                                                                                      |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| The pace is `pause` or `live`, unset or not a pace            | The maintainer has not said go. A missing or mistyped switch is read as off.             |
| The sprint started more than 24 hours ago, or has not started | A sprint is a short push. It must not keep going because it was forgotten.               |
| Two pull requests by the agent are open                       | The maintainer's review is the limit. More pull requests would only wait.                |
| The agent's oldest open pull request is over 5 days old       | Something is stuck. New work on top of it makes the pile bigger and the conflicts worse. |
| No issue can be built                                         | There is nothing to do.                                                                  |

A pull request is the agent's when `claude[bot]` opened it or it carries the label `agent`. To name other accounts, set the repository variable `AGENT_LOGINS` to a comma-separated list.

It builds the oldest open issue that carries `agent-ready`, and passes over an issue when:

| Condition                                                          | Why                                                                                      |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Someone other than the owner applied `agent-ready`                 | Only the maintainer gives the agents work. The decision names the issue and the account. |
| The issue's history does not show who applied the label            | An order nobody can be shown to have given is not an order.                              |
| It carries `agent-working`                                         | A run is already building it.                                                            |
| It carries `good first issue` or `help wanted`                     | Those are kept for people.                                                               |
| It is assigned to anyone but the agent                             | A person has claimed it.                                                                 |
| Someone else changed its title or text after the owner labelled it | The maintainer approved an earlier version. Apply the label again to approve this one.   |
| An open pull request of this repository refers to it               | Someone is already on it, or the agent already built it.                                 |
| In a sprint, neither its title nor its labels contain the topic    | The sprint is about something else.                                                      |

## Reading the decision

The gate prints one line of JSON and writes `run`, `issue`, `reason` and `decision` to the step's outputs:

```json
{
  "run": false,
  "reason": "Pace is pause: the repository variable AGENT_PACE is not set.",
  "issueNumber": null,
  "pace": "pause",
  "counted": {
    "openPullRequests": 7,
    "openAgentPullRequests": 0,
    "oldestAgentPullRequestAgeDays": null,
    "issuesLabelledReady": 0,
    "issuesEligible": 0
  },
  "agentPullRequests": [],
  "issues": [],
  "checkedAt": "2027-01-01T20:52:57.967Z"
}
```

`issues` lists every open issue that carries `agent-ready`, with `eligible` and the reason. The gate counts even when the pace says not to run, so the decision always shows what it would have to work with.

| Exit code | Meaning                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------- |
| 0         | It decided: run, or do not run.                                                                                   |
| 2         | It could not read something (the pull requests, the issues, an issue's history or last edit). Nothing is decided. |

A read that fails is never taken for "nothing there": an empty answer and no answer are different facts, and only the first may start a run.

To see the decision from your own machine:

```bash
GH_TOKEN=$(gh auth token) AGENT_PACE=$(gh variable get AGENT_PACE) npx tsx scripts/developer-gate.ts --repo orad86/ai-aero-tools
```

To see it under the workflow's own token, which is what counts, start the `Developer` workflow by hand: `gh workflow run developer.yml`. It also runs, as a dry run, on a pull request that changes the gate.

## What the gate does not check

- A pull request tied to an issue only through the "Development" box of the page or a commit message. GitHub records a cross-reference when a pull request's title, description or a comment mentions the issue, and that is what the gate reads.
- A person who claims an issue in a comment without being assigned. The Developer's instructions tell it to stop when it reads one.
- Whether the owner's label was applied by the owner in person or by a tool that uses the owner's account.
- Whether the issue is well written. That is the maintainer's part.
