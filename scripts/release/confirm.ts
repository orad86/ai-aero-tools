// The Release Engineer's second half: after the Release workflow finishes for a tag, is the version
// on npm? It comments the answer on the release issue and closes the issue when npm has the version.
// When the run failed or npm does not have the version, the issue stays open with what failed.
//
//   npx tsx scripts/release/confirm.ts --tag v3.1.38 --run-id 123 --conclusion success
//
// It reads GitHub through the gh CLI (GH_TOKEN) and npm through "npm view". Without an open release
// issue for the tag it writes nothing on GitHub.

import { appendFileSync, readFileSync } from "node:fs";

import { isVersion } from "./evaluate";
import { issueTitle, openReleaseIssues } from "./file";
import type { GitHub } from "./github";
import { gh, npmVersions, read } from "./github";

export interface ConfirmInput {
  repo: string;
  packageName: string;
  /** The tag the Release workflow ran for. */
  tag: string;
  runId: number;
  /** The conclusion of the Release run: success, failure, cancelled... */
  conclusion: string;
}

export interface ConfirmDeps {
  github: GitHub;
  npmVersions: (packageName: string) => string[];
  /** Tries to read npm this many times: the registry can lag a publish by some seconds. */
  attempts: number;
  sleep: (milliseconds: number) => void;
}

export interface Confirmation {
  published: boolean;
  comment: string;
  /** The issue commented on, or null when there was none. */
  issue: number | null;
  closed: boolean;
}

interface Job {
  name: string;
  conclusion: string | null;
  html_url: string;
}

function failedJobs(github: GitHub, repo: string, runId: number): string {
  const pages = github.getPages(`repos/${repo}/actions/runs/${runId}/jobs?per_page=100`) as Array<{
    jobs: Job[];
  }>;
  const jobs = pages.reduce<Job[]>((all, page) => all.concat(page.jobs), []);
  const failed = jobs.filter((job) => job.conclusion !== "success" && job.conclusion !== "skipped");
  return failed.length > 0
    ? failed.map((job) => `[${job.name}](${job.html_url}) (${job.conclusion})`).join(", ")
    : "none reported";
}

function npmHas(deps: ConfirmDeps, packageName: string, version: string): string | true {
  let reason = "";
  for (let attempt = 1; attempt <= deps.attempts; attempt += 1) {
    const versions = read(() => deps.npmVersions(packageName));
    if (versions.ok && versions.value.includes(version)) return true;
    reason = versions.ok
      ? `npm does not list ${version} (it lists ${versions.value.length} versions)`
      : `npm could not be read: ${versions.error}`;
    if (attempt < deps.attempts) deps.sleep(20_000);
  }
  return reason;
}

export function confirm(input: ConfirmInput, deps: ConfirmDeps): Confirmation {
  const { repo, packageName, tag, runId, conclusion } = input;
  const version = tag.replace(/^v/, "");
  if (!tag.startsWith("v") || !isVersion(version)) throw new Error(`not a release tag: ${tag}`);
  const runUrl = `https://github.com/${repo}/actions/runs/${runId}`;
  const succeeded = conclusion === "success";
  // After a failed run one reading is enough: nothing more is on its way to npm.
  const onNpm = npmHas(succeeded ? deps : { ...deps, attempts: 1 }, packageName, version);
  const published = succeeded && onNpm === true;

  const lines = published
    ? [
        `Published: npm has \`${packageName}@${version}\` (\`npm view ${packageName} versions\`).`,
        `The Release run succeeded: ${runUrl}`,
      ]
    : [
        `Not confirmed: ${tag} is not fully published.`,
        "",
        `- The Release run concluded \`${conclusion}\`: ${runUrl}`,
        ...(succeeded
          ? []
          : [`- Jobs that did not succeed: ${failedJobs(deps.github, repo, runId)}`]),
        `- npm: ${onNpm === true ? `has \`${packageName}@${version}\`` : onNpm}`,
        "",
        "This issue stays open.",
      ];
  const comment = lines.join("\n");

  const issue = openReleaseIssues(deps.github, repo).find((i) => i.title === issueTitle(version));
  if (!issue) return { published, comment, issue: null, closed: false };
  deps.github.send("POST", `repos/${repo}/issues/${issue.number}/comments`, { body: comment });
  if (published)
    deps.github.send("PATCH", `repos/${repo}/issues/${issue.number}`, {
      state: "closed",
      state_reason: "completed",
    });
  return { published, comment, issue: issue.number, closed: published };
}

function argument(argv: string[], name: string): string {
  const index = argv.indexOf(name);
  const value = index >= 0 ? argv[index + 1] : undefined;
  if (value === undefined) throw new Error(`missing ${name}`);
  return value;
}

function main(): void {
  const argv = process.argv.slice(2);
  const repo = process.env.GITHUB_REPOSITORY ?? "orad86/ai-aero-tools";
  const packageName = (JSON.parse(readFileSync("package.json", "utf8")) as { name: string }).name;
  const result = confirm(
    {
      repo,
      packageName,
      tag: argument(argv, "--tag"),
      runId: Number(argument(argv, "--run-id")),
      conclusion: argument(argv, "--conclusion"),
    },
    {
      github: gh,
      npmVersions,
      attempts: 9,
      sleep: (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms),
    },
  );
  const where =
    result.issue === null
      ? "No open release issue for this tag: nothing was commented."
      : `Commented on #${result.issue}${result.closed ? " and closed it" : ", which stays open"}.`;
  const report = `${result.comment}\n\n${where}\n`;
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  if (!result.published) process.exit(1);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`release/confirm: ${(error as Error).message}`);
    process.exit(1);
  }
}
