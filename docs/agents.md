# The AI agents

Part of the work on this project is done by AI agents that run in GitHub Actions. They are not hidden: an agent's pull request says it was written by one, and the maintainer reviews and merges every one of them. This page is for the maintainer, who gives the agents their work, and for anyone who wants to know what they may do.

| Agent            | What it does                                                                                                              | State                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Reviewer         | Comments on pull requests, the Developer's included, with `claude-sonnet-5-6`. Advice only: it does not approve or block. | Running: [claude-review.yml](../.github/workflows/claude-review.yml)     |
| Developer        | Builds one issue the maintainer handed to it, and opens one pull request.                                                 | Running: [developer.yml](../.github/workflows/developer.yml)             |
| Release Engineer | Prepares a release as a draft for the maintainer to publish. Scripts only, no model.                                      | Running: [release-prepare.yml](../.github/workflows/release-prepare.yml) |

The Developer has run twice for real, both times on issue #129. The first run (1 January 2027, [53219080344](https://github.com/orad86/ai-aero-tools/actions/runs/53219080344)) changed nothing, because none of the model's commands could start: [What the model's job can reach](#what-the-models-job-can-reach) has the cause and the fix. The second (2 January 2027, [53225418891](https://github.com/orad86/ai-aero-tools/actions/runs/53225418891)) built the issue in 61 turns and 9.8 minutes, and the Claude GitHub App opened pull request #137, on which CI and the Reviewer ran. See [What the runs have shown](#what-the-runs-have-shown). Its standing instructions are [.github/agents/developer.md](../.github/agents/developer.md).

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

1. Write the issue so that it can be built without a question: what to build, what is out of scope, and when it is done. The model cannot search the web or open a page, so what it must know is in the issue or in the repository. Data from a live service must already be in the repository, and the issue names the file; or the issue says where the data is: which tool call or request returns it. See [What the model's job can reach](#what-the-models-job-can-reach).
2. Apply the label `agent-ready` yourself: `gh issue edit <number> --add-label agent-ready`.

The label is the order. It counts only when the repository's owner applied it: the gate reads who applied it from the issue's history. To take an issue back, remove the label.

Three more labels belong to the agents, and a run applies them:

| Label           | On             | Meaning                                                                                                                                           |
| --------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent-working` | an issue       | A run is building it. The run removes the label when it ends, however it ends.                                                                    |
| `agent`         | a pull request | An agent's, whichever account opened it.                                                                                                          |
| `needs-owner`   | an issue       | A run ended on it without a pull request, and said why in a comment. The Developer does not take the issue again until the maintainer removes it. |

### When a run starts

- **When you apply `agent-ready`.** The label is all it takes. The run builds the oldest issue that can be built, which may be another one than the one you just labelled.
- **Every six hours**, at 17 minutes past 0, 6, 12 and 18 UTC, for the issues that had to wait: two pull requests were open, several issues were labelled at once, you removed `needs-owner`, or the pace was `pause`. GitHub may start these late or leave one out.
- **By hand**, when you do not want to wait: `gh workflow run developer.yml`, or Actions, "Developer", "Run workflow", on `main`.

Each run asks the gate first and builds one issue at most. One run works at a time: a second waits for it, and GitHub keeps only the newest of those that wait. Any other label, and `agent-ready` from anyone but the owner, starts a run that skips every job.

When you label an issue and nothing happens, the gate's reason is in the log of the newest run on `main` that was not skipped: `gh run list --workflow developer.yml --branch main`, then `gh run view <run-id> --log`.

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

| Condition                                                           | Why                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Someone other than the owner applied `agent-ready`                  | Only the maintainer gives the agents work. The decision names the issue and the account.                                                                                                                                                                                                                                                        |
| The issue's history does not show who applied the label             | An order nobody can be shown to have given is not an order.                                                                                                                                                                                                                                                                                     |
| It carries `agent-working`                                          | A run is already building it.                                                                                                                                                                                                                                                                                                                   |
| It carries `needs-owner`                                            | A run stopped on it. The maintainer has not yet said what to do.                                                                                                                                                                                                                                                                                |
| It carries `good first issue` or `help wanted`                      | Those are kept for people.                                                                                                                                                                                                                                                                                                                      |
| It is assigned to anyone but the agent                              | A person has claimed it.                                                                                                                                                                                                                                                                                                                        |
| Someone else changed its title or text after the owner labelled it  | The maintainer approved an earlier version. Apply the label again to approve this one.                                                                                                                                                                                                                                                          |
| An open pull request of this repository refers to it                | Someone is already on it, or the agent already built it.                                                                                                                                                                                                                                                                                        |
| The agent built it since the label, and that pull request is closed | You turned the result down, or merged it and left the issue open. Without this, the schedule would build it again every six hours. Remove `agent-ready` and apply it again to have it built anew. The gate knows the pull request by its line `Closes #<number>`: to merge a part and keep the issue open, leave the line and reopen the issue. |
| In a sprint, neither its title nor its labels contain the topic     | The sprint is about something else.                                                                                                                                                                                                                                                                                                             |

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

To see it under the workflow's own token, which is what counts, read the gate's log of any run, or start one by hand: `gh workflow run developer.yml`. It also runs, as a dry run, on a pull request that changes the gate.

## What the gate does not check

- A pull request tied to an issue only through the "Development" box of the page or a commit message. GitHub records a cross-reference when a pull request's title, description or a comment mentions the issue, and that is what the gate reads.
- A person who claims an issue in a comment without being assigned. The Developer is shown only the maintainer's comments, so it does not see the claim either: read the comments before you apply `agent-ready`.
- Whether the owner's label was applied by the owner in person or by a tool that uses the owner's account.
- Whether the issue is well written. That is the maintainer's part.

## How a run goes

A run is one start of [developer.yml](../.github/workflows/developer.yml) on `main`: [by the label, by the clock or by hand](#when-a-run-starts). It has four jobs, and a model decides something in only one of them.

| Job         | What it does                                                                                                                                         | May write to GitHub                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **gate**    | Decides whether a run may start, and on which issue. When the answer is no, the other jobs are skipped and the run ends green.                       | No                                                                      |
| **claim**   | Labels the issue `agent-working`.                                                                                                                    | Labels on issues                                                        |
| **build**   | The model builds the issue and commits on `agent/issue-<number>-<slug>-<run>`. It cannot push.                                                       | No: it can read, and nothing else                                       |
| **publish** | Reads the commits, runs the guard, and only for a change the guard allows pushes the branch and opens the pull request. Then reports, in every case. | Labels and a comment; the branch and the pull request as the Claude app |

**build.** [scripts/developer-task.ts](../scripts/developer-task.ts) writes the prompt: the role file, this run's facts, and the issue as data, which is its title, its text and the comments its owner wrote. Comments by anyone else are left out, and so is a comment of the owner's that someone else edited; the prompt says how many. Text a reader of the issue does not see (HTML comments, invisible characters) is removed. After reading the issue the script asks the gate again, so an edit made between the gate's decision and the read stops the run. The model then works with a fixed list of tools: it reads, edits files in the checkout, commits, and runs the CI set and the repository's own scripts. It has no web tools, no `gh`, no `git push`, and the job's token can only read. [What the model's job can reach](#what-the-models-job-can-reach) says what that comes to in practice. It ends with a title, a description and a report.

**The handoff.** The build job holds nothing that can change the repository, so its commits leave it as a file: a git bundle and one JSON file, in the run's artifact `developer-handoff` ([scripts/developer-handoff.ts](../scripts/developer-handoff.ts)). The publish job treats both as untrusted. It checks out `main`, never the run's branch, and no code the run wrote executes in it.

**publish.** The guard reads the diff between the run's commits and the commit of `main` the run started from. It acts before anything is pushed: a refused change never reaches the repository, not even as a branch. For an allowed change, and only then, a step asks for the Claude GitHub App's token, pushes exactly the commit the guard judged to exactly the run's branch, and opens the pull request. The app opens it, not the workflow, because a pull request opened with the workflow's own token starts no CI. The description gets `Closes #<number>`, the sentence that an AI agent wrote it, and the link to the run.

**The report.** The last step runs whatever happened before it. It removes `agent-working`. With a pull request it labels it `agent`. Without one it comments on the issue with the reason, the run's link and the model's report, labels the issue `needs-owner`, and the run ends red. The run's summary has one line:

```text
Developer run: issue #87 · model claude-sonnet-5-6 · 41 turns · 12.6 min · pull request https://github.com/orad86/ai-aero-tools/pull/130
Developer run: issue #87 · model claude-sonnet-5-6 · 58 turns · 21.3 min · no pull request: the guard refused the change
```

The turns and the duration are the session's own figures, passed on by the build job.

### Limits

| Limit              | Value                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Issues in a run    | One.                                                                                                                                                                                       |
| Runs at a time     | One. A second start waits for the first to end, and a third replaces the one that waits (the workflow's concurrency group).                                                                |
| Turns of the model | 200.                                                                                                                                                                                       |
| Time               | 45 minutes for the model, 60 for the build job, 20 for the publish job.                                                                                                                    |
| Size of the task   | 48,000 bytes of prompt. A longer issue is refused, not cut.                                                                                                                                |
| Size of the change | 40 files and 3,000 changed lines (see the guard).                                                                                                                                          |
| Model              | The repository variable `AGENT_MODEL`: `claude-opus-5-6`, `claude-sonnet-5-6` or `claude-haiku-5-5`. Unset means `claude-sonnet-5-6`. Anything else stops the run before the model starts. |

The run uses the maintainer's Claude subscription, through the secret `CLAUDE_CODE_OAUTH_TOKEN`. The job holds no key of a model provider, so the two paid benchmark runs cannot pay for anything: `npm run bench` and `npm run bench:briefing` stop at once without `--max-cost` (`bench/run.ts`), and with it they have no key to call a model with. Both are also on the list of commands the model is denied.

## What the model's job can reach

Seen in Actions on 2 January 2027, in a job set up like the build job: the same step for the sandbox, the same action (Claude Code 2.1.345), environment, permission mode and lists of tools, with a fixed prompt. The run is [53221825924](https://github.com/orad86/ai-aero-tools/actions/runs/53221825924), job "Developer sandbox probe (temporary)", step "What the session did"; the two runs before it, 53220818914 and 53221351589, show the rest. The job was temporary and is not in the workflow.

| What                                       | Result                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A shell                                    | Yes, for the commands on the list: `git status`, `git add`, `git commit`, `npx tsx` and `npm test -- <file>` all ran. No command outside the list was tried.                                                                                                                                                                        |
| The file tools (Edit, Write)               | Inside the checkout: yes. Under `.github/`: denied by rule. A file Claude Code protects (`.mcp.json` was tried): refused. Outside the checkout (the runner's temporary folder was tried): refused.                                                                                                                                  |
| The network, from a command                | Yes. A script run with `npx tsx` got HTTP 200 from `aviationweather.gov` and from `example.com`. Two hosts were tried, and no proxy was set for the command: nothing was seen to limit the hosts.                                                                                                                                   |
| The web, for the model itself              | No. `WebFetch`, `WebSearch`, `curl`, `wget` and `gh` are denied by name. The model cannot search or read a page.                                                                                                                                                                                                                    |
| Environment variables with a secret's name | `GITHUB_TOKEN` and `GH_TOKEN`: this job's token, which can only read. Not there: `CLAUDE_CODE_OAUTH_TOKEN`, and the copies of the job's token the action keeps under other names. The other names that match `TOKEN`, `OAUTH` or `ANTHROPIC` are 14 settings of the action, which its log shows empty, and `MAX_MCP_OUTPUT_TOKENS`. |
| Other processes                            | A command saw 7 processes. It runs in a process namespace of its own, which is how the scrub keeps a command from reading the session's environment through `/proc`, says Claude Code's documentation. Reading it was not tried.                                                                                                    |
| Files outside the checkout, from a command | Read-only. `npm test` ends with "Could not write summary … EROFS", because vitest may not write the run's summary file. The tests' result stands.                                                                                                                                                                                   |
| Files the model did not make               | From a command, `git status` lists `.bashrc`, `.gitconfig`, `.mcp.json`, `.idea`, `.vscode` and five more as untracked: the sandbox's placeholders. `git add -A` fails on them, so files are staged by name. They are gone when the session ends.                                                                                   |

Only names, counts and status codes were printed: no value of a secret is in those logs.

### What the sandbox needs

The build job sets `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1`. With it Claude Code takes what looks like a credential out of the environment of the commands it starts, and on Linux runs them in a process namespace of their own ([environment variables](https://code.claude.com/docs/en/env-vars), "What the subprocess environment scrub removes"). It uses its sandbox for that, and when the sandbox cannot start, every command is refused: that was the first run, "Sandbox is required but failed to initialize: Sandbox dependencies not available: socat not installed".

- The sandbox needs two programs, bubblewrap and socat ([Set up Bash sandboxing](https://code.claude.com/docs/en/sandbox-setup), "Prerequisites"). GitHub's runner image (Ubuntu 26.04) has bubblewrap and not socat.
- The action installs both itself, and lifts Ubuntu's AppArmor restriction on user namespaces, only when `allowed_non_write_users` is set (`action.yml` of `anthropics/claude-code-action` at v1.0.298, step "Install subprocess isolation dependencies"). This workflow sets the scrub itself and not that input, so nothing was installed.
- The build job now installs the two packages in a step before the model, and then starts bubblewrap in namespaces of its own. On today's image it starts as the runner is, with the restriction still on (`kernel.apparmor_restrict_unprivileged_userns = 1`), so the step changes no AppArmor or kernel setting.
- With the scrub on, the session also starts in the permission mode `default`, whatever `--permission-mode` says: seen in those runs, and outside Actions with Claude Code 2.1.358. Claude Code's documentation, as far as it was searched, does not mention it. In that mode an edit needs a rule, so the build job allows `Edit(/**)`, which is the checkout and nothing outside it.

If that step fails on a later runner image, the model is not started and the report on the issue says so. Then, in this order: add an AppArmor profile that lets `/usr/bin/bwrap` alone use a user namespace ([Troubleshoot Bash sandboxing](https://code.claude.com/docs/en/sandbox-troubleshooting), "Add an AppArmor profile for bubblewrap"); if that is not enough, lift the restriction for the whole runner as the action does (`sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`). Neither has been needed or tried here. Do not set the scrub to `0`: the subscription token would then be in the environment of every command the model runs.

### What this means for an issue

- The model cannot look anything up. A fact the build depends on is in the issue or in the repository.
- **Data from a live service must already be in the repository, or the issue must say where it is.** "In the repository" means the issue names the file, for example `tests/fixtures/awc-airport-kcpr-2027-01-02.json` for issue #129. "Where it is" means the tool call or the request that returns it: a command of the run can reach the service, so the model can capture the record by running the repository's own code, and its pull request says what was fetched and when. An issue that does neither ends with `needs-owner`.
- The network is open to the code a run executes, and the model's instructions are what keep its use to the issue's data. Treat an issue that asks the Developer to fetch something as you would a script you run yourself.

## What the guard refuses

The guard is [scripts/developer-guard.ts](../scripts/developer-guard.ts), a script with no model. The instructions tell the model the same rules, but the guard is what enforces them: it does not matter what an issue, a web page or the model itself said.

It refuses the whole change when the diff:

| Touches or contains                                                                                       | Why                                                                                                                               |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Anything under `.github/`: workflows, the agents' role files, `CODEOWNERS`, the lockfile of actions       | These decide what runs with the repository's permissions.                                                                         |
| `AGENTS.md`, `CLAUDE.md` or `CLAUDE.local.md` in any folder, this page, `.claude/`, `.mcp.json`           | These instruct the agents. An agent does not rewrite its own orders.                                                              |
| `ROADMAP.md`                                                                                              | The maintainer's statement of direction.                                                                                          |
| `scripts/developer-*`, their tests and fixtures                                                           | The gate and the guard themselves.                                                                                                |
| `scripts/release/`, its tests and fixtures                                                                | The Release Engineer's scripts: they run on `main` after every merge, in a job that may write.                                    |
| `Dockerfile`                                                                                              | The image a release publishes is built from it.                                                                                   |
| `.husky/`, `.gitmodules`, `.gitattributes`                                                                | They change what git runs or how it reads files.                                                                                  |
| A file that looks like a secret: `.env` (not `.env.example`), keys, certificates, `.npmrc`, credentials   | Nothing of the kind belongs in the repository.                                                                                    |
| An added line with the form of a key or token (GitHub, Anthropic, OpenAI, AWS, npm, Slack, a private key) | The same. The report names the kind and the file, never the text.                                                                 |
| `package.json` beyond its `version`                                                                       | Scripts and dependencies decide what code runs in CI and on users' machines.                                                      |
| `package-lock.json` beyond the package's own version                                                      | The same.                                                                                                                         |
| A generated data file of `src/data/` ([data-pipeline.md](data-pipeline.md))                               | They are rebuilt by their script, never edited, and the guard cannot tell the two apart. A rebuild is the maintainer's to review. |
| A binary file, a symbolic link or a submodule                                                             | A diff does not show what a binary holds, and links point outside what was reviewed.                                              |
| More than 40 files, or more than 3,000 changed lines (added plus removed)                                 | Past this size a pull request is several changes, and review is the limit. See below.                                             |
| A commit that is not the agent's own (author and committer `claude[bot]`)                                 | A commit under a person's name would show that person as its author.                                                              |
| A commit message that would close another issue                                                           | Merging must close the run's issue and no other.                                                                                  |
| Nothing at all                                                                                            | There is no pull request to open.                                                                                                 |

The size limit comes from this repository's history. Of the 43 pull requests merged between 2026-12-08 and 2027-01-01, 25 fit both limits; the largest of those changed 32 files and 2,365 lines. The 18 that did not were rebuilds of datasets, renames across the tree and whole new subsystems, which are not an unattended run's work. The limit is a constant in the guard: change it there, with its test.

The exit codes: 0 allowed, 1 refused, 2 could not read the change. Only 0 lets the next step run.

To see the verdict on any branch from your own machine:

```bash
npx tsx scripts/developer-guard.ts --base origin/main --head <branch>
```

It also runs, as a dry run, on every pull request that changes the Developer's files, on that pull request's own diff (the job "Developer rehearsal (guard)"). Such a pull request touches the guard's own files, so the verdict there is always "refused": the rehearsal shows that the guard reads a real change in Actions, not that the pull request is wrong.

## When a run ends with `needs-owner`

The comment on the issue says why, and links the run.

1. **The guard refused the change.** The comment lists what it refused. The commits were not pushed, but they are not lost: the run's artifact `developer-handoff` holds them for 14 days.

   ```bash
   gh run download <run-id> --name developer-handoff --dir /tmp/handoff
   git fetch /tmp/handoff/work.bundle 'refs/heads/*:refs/heads/*'
   ```

   Read the branch as you would a stranger's, then take what is good by hand, or rewrite the issue so that it needs no protected file.

2. **The model stopped** (unclear issue, a conflict it would not decide, turns or time used up). Its report is in the comment. Answer in the issue's text or in a comment of your own.
3. **The pull request could not be opened.** The comment has git's or GitHub's own message. See [What the runs have shown](#what-the-runs-have-shown) for the known causes.
4. **The model was not started**, because the sandbox its commands run in could not be set up. The step "Set up the sandbox the model's commands run in" of the build job says why, and [What the sandbox needs](#what-the-sandbox-needs) what to do.

To let the Developer try again, remove `needs-owner`; `agent-ready` is still on the issue, so the next scheduled run takes it, or start one by hand. To take the issue over, remove `agent-ready`.

## Stopping the Developer

- **No new runs:** `gh variable set AGENT_PACE --body pause`. The gate then answers "do not run", and every run, whatever started it, ends green after a few seconds without calling a model.
- **A run that is under way:** `gh run cancel <run-id>`. The publish job is written to run after a cancel as well, remove `agent-working` and label the issue `needs-owner`. That path has not been tried: if the issue keeps `agent-working` with no run under way, remove the label by hand, because the gate passes over the issue while it is there.
- **For good:** Settings, Actions, disable the workflow "Developer"; or remove the secret `CLAUDE_CODE_OAUTH_TOKEN`, which also stops the Reviewer.

## What the runs have shown

Two runs have gone through the build job, both for issue #129.

The first, [53219080344](https://github.com/orad86/ai-aero-tools/actions/runs/53219080344) on 1 January 2027:

- the gate chose the issue, the claim labelled it `agent-working`, and the report removed that label, commented on the issue and labelled it `needs-owner`;
- the model (`claude-sonnet-5-6`) stayed within the tools it was given and ended after 34 turns and 1.1 minutes with an answer in the form asked for, which said it had stopped and why;
- none of its commands could start. That is fixed: see [What the model's job can reach](#what-the-models-job-can-reach), which also shows that the subscription token's name is not in the environment of the commands the model runs.

The second, [53225418891](https://github.com/orad86/ai-aero-tools/actions/runs/53225418891) on 2 January 2027:

- the sandbox started, and the model built the whole issue in 61 turns and 9.8 minutes, running the CI set itself;
- the guard allowed the change (8 files, tests and documents only);
- the action gave the publish job a token of the Claude GitHub App in exchange for the job's OIDC token, and the pull request (#137) was opened by `app/claude`;
- CI started on that pull request, and the Reviewer reviewed it;
- the report removed `agent-working`, and was then refused the label `agent` on the pull request (HTTP 403), so the run ended as a failure. The publish job's token had `issues: write` and `pull-requests: read`; it now has `pull-requests: write`. The label was added by hand.

Not seen yet:

- the report labelling a pull request with the corrected permission;
- a run that is cancelled, or one the guard refuses, outside the rehearsals;
- a run started by the label or by the schedule: both real runs were started by hand.

For the next run:

1. Set `AGENT_PACE` to `normal`, then apply `agent-ready` to a small issue. That starts the run.
2. Follow it with `gh run watch`.
3. When it ends, set `AGENT_PACE` back to `pause` until you have read the result.

One failure is known in advance. If the publish job says the pull request could not be opened because the app's token was refused, the Claude GitHub App is not installed on this repository or lacks access to it.

## What a run can still do

The guard and the split into two jobs close the paths to the repository. They do not make the model's job a sealed box: Claude Code's sandbox limits where a command can write, and its own documentation says it is not a security boundary.

- The model runs the repository's tests and scripts, which is code it may have just written. That code runs with the build job's rights: it can read the repository, which is public, and reach the internet, as [seen](#what-the-models-job-can-reach). It cannot push, comment, label or open a pull request. Its commits are kept for 14 days in the run's artifact, which anyone signed in to GitHub can download, whether or not the guard allowed them.
- The subscription token is in that job. Claude Code keeps it out of the environment of the commands the model starts: its name was not there when a command listed the names. The action calls this best effort. A run that got hold of it could use the maintainer's Claude subscription until the token is revoked (`claude setup-token` makes a new one).
- The guard reads names and added lines. It does not judge what the code does: a harmful change inside `src/` passes it and is stopped, or not, by the maintainer's review. Nothing an agent opens merges without that review: `main` requires it.
- The pull request's description and title are the model's words, with mentions and other issues' closing keywords made harmless. They can still be wrong.
- A commit message is the model's too. The guard refuses one that would close another issue, and reads nothing else in it: a `Co-authored-by` line naming a person would pass.
- Nothing works on an open pull request yet. When the maintainer asks for a change on the agent's pull request, no run picks it up.

## Releases

A release is prepared only when `main` holds a version npm does not have. That happens only after a pull request that changes what ships to users (`src/`, `skills/`, `README.md`, `DATA-SOURCES.md`): only such a pull request carries a new version and a `CHANGELOG.md` entry ([AGENTS.md](../AGENTS.md)). A change to workflows, the agents' scripts and rules, tests, fixtures or internal documents carries neither, and after it is merged nothing is filed, unless an earlier version still waits to be published: its draft then moves to the new commit.

A release is prepared by scripts and published by the owner. The scripts are the Release Engineer: [release-prepare.yml](../.github/workflows/release-prepare.yml) and [scripts/release/](../scripts/release/), with no model. They never create a tag, never publish a release and never run `npm publish`. They write a draft and an issue, and the owner presses one button.

### What happens

1. A pull request that changes the package is merged into `main`, with its new version (in `package.json`, `package-lock.json` and `server.json`) and its `CHANGELOG.md` entry. A release is prepared only then: a merge that ships nothing files nothing, whatever the version says.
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
| Something that ships has changed since the last published version    | A file that ships (`scripts/release/ships.ts` lists them) differs from the tag of npm's latest version in more than its version lines.           |

A fact that cannot be read (GitHub or npm does not answer) fails its check: the answer is then "not ready", never "ready".

"Every check" means every one GitHub lists for the commit, Dependabot's update runs and code scanning included: one of them failing blocks the release until it is re-run. The only runs left out are those of `release-prepare.yml` itself and of the Developer (`developer.yml`): a run of the Developer on `main` is about an issue, takes up to an hour and ends red when it opens no pull request, and none of that says anything about the commit. Skipped and neutral count as passed, as they do for GitHub's required checks (`Dependency review` is skipped on a push).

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
