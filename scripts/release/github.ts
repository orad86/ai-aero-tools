// The two outside sources of the release scripts: GitHub's REST API, through the gh CLI (which
// signs in with GH_TOKEN), and the npm registry, through "npm view". The tests replace both.

import { execFileSync } from "node:child_process";

import type { Source } from "./evaluate";

export interface GitHub {
  /** One JSON document. */
  get(path: string): unknown;
  /** Every page of a list, one element per page. */
  getPages(path: string): unknown[];
  /** A file of the repository as text. */
  getText(path: string): string;
  send(method: "POST" | "PATCH", path: string, body: unknown): unknown;
}

function run(command: string, args: string[], input?: string): string {
  try {
    return execFileSync(command, args, {
      encoding: "utf8",
      input,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? "").trim();
    const reason = stderr.split("\n")[0] || (error as Error).message;
    throw new Error(`${command} ${args[0]} ${args[args.length - 1]}: ${reason}`);
  }
}

export const gh: GitHub = {
  get: (path) => JSON.parse(run("gh", ["api", path])),
  getPages: (path) => JSON.parse(run("gh", ["api", "--paginate", "--slurp", path])),
  getText: (path) => run("gh", ["api", "-H", "Accept: application/vnd.github.raw+json", path]),
  send: (method, path, body) =>
    JSON.parse(run("gh", ["api", "--method", method, path, "--input", "-"], JSON.stringify(body))),
};

/** Every version npm has of a package ("npm view <name> versions --json"). */
export function npmVersions(packageName: string): string[] {
  const parsed: unknown = JSON.parse(run("npm", ["view", packageName, "versions", "--json"]));
  // npm prints a bare string when the package has one version.
  const versions = typeof parsed === "string" ? [parsed] : parsed;
  if (!Array.isArray(versions) || !versions.every((version) => typeof version === "string"))
    throw new Error(`npm view ${packageName} versions: unexpected answer`);
  return versions as string[];
}

/** Reads a fact, keeping the reason when it cannot be read. */
export function read<T>(reader: () => T): Source<T> {
  try {
    return { ok: true, value: reader() };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}
