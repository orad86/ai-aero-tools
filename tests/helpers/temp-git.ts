// A throwaway git repository for the tests of the Developer's scripts: real git, real commits.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const AGENT = {
  name: "claude[bot]",
  email: "41898282+claude[bot]@users.noreply.github.com",
};
export const PERSON = { name: "A Person", email: "person@example.com" };

export interface TempRepo {
  dir: string;
  git: (args: readonly string[]) => string;
  write: (path: string, content: string | Buffer) => void;
  /** Stages everything and commits it. Returns the commit. */
  commit: (message: string, as?: { name: string; email: string }) => string;
  remove: () => void;
}

export function tempRepo(): TempRepo {
  const dir = mkdtempSync(join(tmpdir(), "developer-test-"));
  const git = (args: readonly string[]): string =>
    execFileSync("git", ["-C", dir, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      // Nothing of the machine's own git configuration: no signing, no hooks, no templates.
      env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    });
  git(["init", "--quiet", "--initial-branch", "main"]);
  const write: TempRepo["write"] = (path, content) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  };
  const commit: TempRepo["commit"] = (message, as = AGENT) => {
    git(["add", "--all"]);
    git([
      "-c",
      `user.name=${as.name}`,
      "-c",
      `user.email=${as.email}`,
      "commit",
      "--quiet",
      "--allow-empty",
      "-m",
      message,
    ]);
    return git(["rev-parse", "HEAD"]).trim();
  };
  return { dir, git, write, commit, remove: () => rmSync(dir, { recursive: true, force: true }) };
}
