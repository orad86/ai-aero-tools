# The AI agents

Part of the work on this project is done by AI agents that run in GitHub Actions. They are not hidden: an agent's pull request says it was written by one, and the maintainer reviews and merges every one of them. This page is for the maintainer, who gives the agents their work, and for anyone who wants to know what they may do.

| Agent            | What it does                                                                         | State                                                                    |
| ---------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Reviewer         | Comments on pull requests. Advice only: it does not approve or block.                | Running: [claude-review.yml](../.github/workflows/claude-review.yml)     |
| Developer        | Builds one issue the maintainer handed to it, and opens one pull request.            | Gate and role only: [developer.yml](../.github/workflows/developer.yml)  |
| Release Engineer | Prepares a release as a draft for the maintainer to publish. Scripts only, no model. | Running: [release-prepare.yml](../.github/workflows/release-prepare.yml) |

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

## Releases

A release is prepared by scripts and published by the owner. The scripts are the Release Engineer: [release-prepare.yml](../.github/workflows/release-prepare.yml) and [scripts/release/](../scripts/release/), with no model. They never create a tag, never publish a release and never run `npm publish`. They write a draft and an issue, and the owner presses one button.

### What happens

1. A pull request with a new version (in `package.json`, `package-lock.json` and `server.json`) and its `CHANGELOG.md` entry is merged into `main`.
2. The job **Prepare the release** starts on that commit. The other workflows have only just started, so it waits for them, 45 minutes at most, and then runs the checks below.
3. When every check passes it writes two things, and updates them if they exist:
   - a draft release `vX.Y.Z` on that exact commit, whose notes are the `CHANGELOG.md` entries of every version after the last one on npm, unchanged, then the checks with their evidence and what publishing does;
   - an issue `Release vX.Y.Z is ready to publish`, labelled `release` and assigned to the owner, with the link to the draft.
4. The owner opens the draft, reads it and presses **Publish release**. That creates the tag `vX.Y.Z` on the commit. The tag starts [release.yml](../.github/workflows/release.yml), which runs CI again and publishes to npm, GHCR and the MCP Registry.
5. When release.yml finishes, the job **Confirm the release** reads npm. If npm has the version it says so on the issue and closes it. If the run failed, or npm does not have the version, the issue stays open with the jobs that failed and the link to the run.

When a check fails, nothing is filed. The run's summary (Actions, "Release preparation") has the table of checks with the evidence of each, and names the one that failed.

### The checks

| Check                                                                | Passes when                                                                                                                                      |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| package.json, package-lock.json and server.json agree on the version | Every place the three files state the version says the same, the image tag in `server.json` included.                                            |
| No tag exists                                                        | No tag `vX.Y.Z`.                                                                                                                                 |
| No GitHub release exists                                             | No published release `vX.Y.Z`. A draft does not count: it is the one to update.                                                                  |
| npm does not have the version                                        | `npm view ai-aero-tools versions` lists neither this version nor a later one.                                                                    |
| CHANGELOG.md has an entry                                            | A heading `## [X.Y.Z]`.                                                                                                                          |
| release.yml publishes to npm when a tag v\* is pushed                | The file at that commit has `on: push: tags: ["v*"]` and an `npm publish` with `--provenance`.                                                   |
| Every check on the commit has completed successfully                 | Every check run, workflow run and commit status of the commit has finished as success, skipped or neutral, and there is at least one. See below. |
| The commit is the head of main                                       | `main` still points to the commit. When it has moved, the run for the newer commit decides.                                                      |

A fact that cannot be read (GitHub or npm does not answer) fails its check: the answer is then "not ready", never "ready".

"Every check" means every one GitHub lists for the commit, Dependabot's update runs and code scanning included: one of them failing blocks the release until it is re-run. The only runs left out are those of `release-prepare.yml` itself. Skipped and neutral count as passed, as they do for GitHub's required checks (`Dependency review` is skipped on a push).

Version numbers may skip. 3.1.37 was never merged, and the notes for 3.1.38 hold only its own entry. When several versions were merged without a release, the notes hold all their entries, newest first, as in the changelog.

### What the owner does

- **To release:** open the issue, open the draft, read it, press **Publish release**. Then watch for the comment on the issue.
- **To release later:** nothing. The draft and the issue wait. When `main` moves to a newer version, a new draft and issue are filed and the older issue is closed with a comment; delete the older draft.
- **To check without filing:** Actions, "Release preparation", "Run workflow", with "Report only" ticked. Or locally, with `gh` signed in: `npx tsx scripts/release/prepare.ts`.
- **To file again** (after re-running a failed check, for example): "Run workflow" without "Report only", or `gh workflow run release-prepare.yml`.

An edit to the draft's notes is lost when the draft is filed again. Edit just before publishing, or edit the release after it is published.

### The one step that is not proven yet

The flow depends on this: the tag that **Publish release** creates must start release.yml, which runs `on: push: tags`.

What GitHub's documentation says: an event caused by a workflow's `GITHUB_TOKEN` starts no workflow run ("events triggered by the `GITHUB_TOKEN` will not create a new workflow run", [Triggering a workflow](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)). That is why this workflow only writes a draft: if it published the release itself, release.yml would not start. The owner's click is not a `GITHUB_TOKEN` event.

What it does not say: that a tag created by publishing a release from the web page counts as a pushed tag. The REST reference says only that `target_commitish` "determines where the Git tag is created from". So this is expected, and not confirmed from the documentation.

What this repository's history shows: release 3.1.20 was created on a commit SHA, not on an existing tag, and was published at 20:03:41 UTC on 2026-12-29. Release run [52602805964](https://github.com/orad86/ai-aero-tools/actions/runs/52602805964) started two seconds later, with the event `push` and the ref `v3.1.20`. That is what the one-click path needs, seen once. It does not show whether that release was published from the web page or with `gh release create`.

So after pressing **Publish release**, check that a Release run appears under Actions within a minute. The first release made this way settles it.

A pushed tag is known to start release.yml: the Release runs for 3.1.15, 3.1.31 and 3.1.36 began minutes before their releases were published. To use that path instead, push the tag first and then publish the draft, which attaches to the tag:

```bash
git fetch origin && git tag vX.Y.Z <commit> && git push origin vX.Y.Z
```

The issue gives this command with the version and the commit filled in.

If you published and no Release run appeared, the tag exists and nothing went to npm. Deleting the tag and pushing it again with git starts release.yml. What GitHub then does to the published release is not covered here: look at the release page afterwards.

### Files

- [scripts/release/prepare.ts](../scripts/release/prepare.ts): reads the facts (GitHub through `gh api`, npm through `npm view`), waits for unfinished checks, and with `--file` files the draft and the issue.
- [scripts/release/evaluate.ts](../scripts/release/evaluate.ts): the checks and the notes. It reads nothing itself, so each rule has a test.
- [scripts/release/file.ts](../scripts/release/file.ts): the draft release and the issue.
- [scripts/release/confirm.ts](../scripts/release/confirm.ts): the comment after release.yml finishes.
- `tests/release/`, with answers recorded from the GitHub API and npm in `tests/fixtures/release/`.
