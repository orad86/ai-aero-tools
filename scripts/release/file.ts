// Files a ready release for the owner: one draft release and one issue. Nothing here publishes:
// a draft release creates no tag, and only the owner's "Publish release" does.

import type { Result } from "./evaluate";
import { isVersion, RELEASE_WORKFLOW } from "./evaluate";
import type { GitHub } from "./github";

export const RELEASE_LABEL = "release";

export function issueTitle(version: string): string {
  return `Release v${version} is ready to publish`;
}

const ISSUE_TITLE = /^Release v(\S+) is ready to publish$/;

interface Release {
  id: number;
  tag_name: string;
  draft: boolean;
  html_url: string;
}

interface Issue {
  number: number;
  title: string;
  html_url: string;
  pull_request?: unknown;
}

export interface Filed {
  draftUrl: string;
  issueUrl: string;
  /** What was done, for the run summary. */
  actions: string[];
}

/** The open issues labelled "release" (the list also returns pull requests: they are left out). */
export function openReleaseIssues(github: GitHub, repo: string): Issue[] {
  const pages = github.getPages(
    `repos/${repo}/issues?labels=${RELEASE_LABEL}&state=open&per_page=100`,
  ) as Issue[][];
  return pages.reduce<Issue[]>((all, page) => all.concat(page), []).filter((i) => !i.pull_request);
}

function fileDraft(github: GitHub, result: Result, actions: string[]): Release {
  const { repo, tag, version, commit, notes } = result;
  const pages = github.getPages(`repos/${repo}/releases?per_page=100`) as Release[][];
  const releases = pages.reduce<Release[]>((all, page) => all.concat(page), []);
  if (releases.some((release) => release.tag_name === tag && !release.draft))
    throw new Error(`a published release ${tag} exists: nothing is filed`);
  const body = {
    tag_name: tag,
    target_commitish: commit,
    name: version,
    body: notes,
    draft: true,
    prerelease: String(version).includes("-"),
  };
  const existing = releases.find((release) => release.tag_name === tag && release.draft);
  if (existing) {
    const updated = github.send("PATCH", `repos/${repo}/releases/${existing.id}`, body) as Release;
    actions.push(`Updated the draft release ${tag}: ${updated.html_url}`);
    return updated;
  }
  const created = github.send("POST", `repos/${repo}/releases`, body) as Release;
  actions.push(`Created the draft release ${tag}: ${created.html_url}`);
  return created;
}

export function renderIssue(result: Result, draftUrl: string): string {
  const { repo, tag, commit, branch, packageName, version } = result;
  const runs = `https://github.com/${repo}/actions/workflows/release.yml`;
  return [
    `\`${packageName}@${version}\` is ready to publish from commit \`${commit}\` of \`${branch}\`.`,
    "",
    `1. Open the draft: ${draftUrl}`,
    "2. Read it. The notes are the changelog entries since the last published version, then the checks.",
    "3. Press **Publish release**.",
    "",
    `Publishing creates the tag \`${tag}\` on that commit. The tag starts \`${RELEASE_WORKFLOW}\`, which publishes to npm. When that run finishes, a comment here says whether npm has the version, and this issue closes if it does.`,
    "",
    `A Release run should appear at ${runs} within a minute of publishing. GitHub's documentation does not say that a tag created by "Publish release" starts a workflow that runs on a pushed tag, so check that page until one release has shown it. A tag pushed with git is known to start it. To use that path, run this before step 3; the draft then attaches to the tag:`,
    "",
    "```bash",
    `git fetch origin && git tag ${tag} ${commit} && git push origin ${tag}`,
    "```",
    "",
    "## Checks",
    "",
    ...result.checks.map((check) => `- Passed: **${check.name}**. ${check.evidence}`),
    "",
    `Filed by \`.github/workflows/release-prepare.yml\` for \`${branch}\`. Its next run replaces this text and the draft's notes.`,
  ].join("\n");
}

/** True when the tag exists: that version's release has been published and is not replaced. */
function hasTag(github: GitHub, repo: string, tag: string): boolean {
  const refs = github.get(`repos/${repo}/git/matching-refs/tags/${tag}`) as Array<{ ref: string }>;
  return refs.some((ref) => ref.ref === `refs/tags/${tag}`);
}

/** Closes the issues of earlier versions that were never published: this release replaces them. */
function closeSuperseded(github: GitHub, result: Result, current: Issue, actions: string[]): void {
  const { repo, tag, commit, branch } = result;
  for (const issue of openReleaseIssues(github, repo)) {
    const other = ISSUE_TITLE.exec(issue.title);
    if (issue.number === current.number || !other || !isVersion(other[1])) continue;
    if (hasTag(github, repo, `v${other[1]}`)) {
      actions.push(`Left #${issue.number} open: the tag v${other[1]} exists`);
      continue;
    }
    github.send("POST", `repos/${repo}/issues/${issue.number}/comments`, {
      body: `Replaced by #${current.number}: \`${branch}\` is now at \`${commit}\` with ${tag}. v${other[1]} has no tag, so it was not published, and the notes of ${tag} include its changelog entry. Its draft release is still there: delete it.`,
    });
    github.send("PATCH", `repos/${repo}/issues/${issue.number}`, {
      state: "closed",
      state_reason: "not_planned",
    });
    actions.push(`Closed #${issue.number} (${issue.title}): replaced by #${current.number}`);
  }
}

/** Creates or updates the draft release and the issue of a ready result. */
export function fileRelease(github: GitHub, result: Result, assignee: string): Filed {
  if (!result.ready || result.version === null || result.notes === null)
    throw new Error("not ready: nothing is filed");
  const actions: string[] = [];
  const draft = fileDraft(github, result, actions);
  const title = issueTitle(result.version);
  const body = renderIssue(result, draft.html_url);
  const existing = openReleaseIssues(github, result.repo).find((issue) => issue.title === title);
  let issue: Issue;
  if (existing) {
    issue = github.send("PATCH", `repos/${result.repo}/issues/${existing.number}`, {
      body,
    }) as Issue;
    actions.push(`Updated the issue #${issue.number}: ${issue.html_url}`);
  } else {
    issue = github.send("POST", `repos/${result.repo}/issues`, {
      title,
      body,
      labels: [RELEASE_LABEL],
      assignees: [assignee],
    }) as Issue;
    actions.push(`Opened the issue #${issue.number}: ${issue.html_url}`);
  }
  closeSuperseded(github, result, issue, actions);
  return { draftUrl: draft.html_url, issueUrl: issue.html_url, actions };
}
