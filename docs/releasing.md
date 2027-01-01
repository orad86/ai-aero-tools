# Releases

A release is prepared by scripts and published by the owner. The scripts are the Release Engineer: [release-prepare.yml](../.github/workflows/release-prepare.yml) and [scripts/release/](../scripts/release/), with no model. They never create a tag, never publish a release and never run `npm publish`. They write a draft and an issue, and the owner presses one button.

## What happens

1. A pull request with a new version (in `package.json`, `package-lock.json` and `server.json`) and its `CHANGELOG.md` entry is merged into `main`.
2. The job **Prepare the release** starts on that commit. The other workflows have only just started, so it waits for them, 45 minutes at most, and then runs the checks below.
3. When every check passes it writes two things, and updates them if they exist:
   - a draft release `vX.Y.Z` on that exact commit, whose notes are the `CHANGELOG.md` entries of every version after the last one on npm, unchanged, then the checks with their evidence and what publishing does;
   - an issue `Release vX.Y.Z is ready to publish`, labelled `release` and assigned to the owner, with the link to the draft.
4. The owner opens the draft, reads it and presses **Publish release**. That creates the tag `vX.Y.Z` on the commit. The tag starts [release.yml](../.github/workflows/release.yml), which runs CI again and publishes to npm, GHCR and the MCP Registry.
5. When release.yml finishes, the job **Confirm the release** reads npm. If npm has the version it says so on the issue and closes it. If the run failed, or npm does not have the version, the issue stays open with the jobs that failed and the link to the run.

When a check fails, nothing is filed. The run's summary (Actions, "Release preparation") has the table of checks with the evidence of each, and names the one that failed.

## The checks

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

## What the owner does

- **To release:** open the issue, open the draft, read it, press **Publish release**. Then watch for the comment on the issue.
- **To release later:** nothing. The draft and the issue wait. When `main` moves to a newer version, a new draft and issue are filed and the older issue is closed with a comment; delete the older draft.
- **To check without filing:** Actions, "Release preparation", "Run workflow", with "Report only" ticked. Or locally, with `gh` signed in: `npx tsx scripts/release/prepare.ts`.
- **To file again** (after re-running a failed check, for example): "Run workflow" without "Report only", or `gh workflow run release-prepare.yml`.

An edit to the draft's notes is lost when the draft is filed again. Edit just before publishing, or edit the release after it is published.

## The one step that is not proven yet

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

## Files

- [scripts/release/prepare.ts](../scripts/release/prepare.ts): reads the facts (GitHub through `gh api`, npm through `npm view`), waits for unfinished checks, and with `--file` files the draft and the issue.
- [scripts/release/evaluate.ts](../scripts/release/evaluate.ts): the checks and the notes. It reads nothing itself, so each rule has a test.
- [scripts/release/file.ts](../scripts/release/file.ts): the draft release and the issue.
- [scripts/release/confirm.ts](../scripts/release/confirm.ts): the comment after release.yml finishes.
- `tests/release/`, with answers recorded from the GitHub API and npm in `tests/fixtures/release/`.
