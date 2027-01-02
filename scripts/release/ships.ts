// The ninth check: has anything that ships changed since the last published version?
// Pure, like evaluate.ts: the comparison is read by scripts/release/prepare.ts.
//
// "Ships" is what release.yml publishes, read from the repository's own files:
//   npm           the `files` of package.json, and package.json itself, which npm packs whatever
//                 `files` says ("npm pack --dry-run" lists nothing else). dist/ is not in the
//                 repository: "npm run build" makes it from src/ with tsconfig.json
//                 (tsc -p tsconfig.json, whose "include" is ["src"], then cp src/data/*.json).
//   GHCR          the image built from the Dockerfile, which copies package.json,
//                 package-lock.json, tsconfig.json, src and skills. .dockerignore decides what it
//                 can copy.
//   MCP Registry  server.json, which "mcp-publisher publish" sends.
// tests/release/ships.test.ts holds the lists below against package.json, tsconfig.json, the
// Dockerfile and release.yml as they are in the repository: a change to what ships fails there.

import type { Check, Source } from "./evaluate";

/** One file of a comparison (GET /repos/{repo}/compare/{base}...{head}). */
export interface ChangedFile {
  filename: string;
  status: string;
  /** The path it had before, when it was renamed. */
  previous_filename?: string;
}

/** What differs between the last published version and the commit. */
export interface Changes {
  /** The tag of the last published version, which the commit is compared with. */
  base: string;
  files: ChangedFile[];
  /** True when the list stopped at GitHub's limit: more files changed than these. */
  cut: boolean;
  /** The version manifests that were modified, as they were at the tag, by path. */
  manifestsAtBase: Record<string, string>;
}

export const SHIPS_CHECK = "ships-changed";

/** The files that state the version. A change to their version lines alone ships nothing new. */
export const VERSION_MANIFESTS = ["package.json", "package-lock.json", "server.json"];

/** The build output named in `files`, and what "npm run build" makes it from. */
export const BUILD_OUTPUT = "dist";
export const BUILD_INPUTS = ["src/", "tsconfig.json"];
/** Published whatever `files` says: npm always packs package.json; the MCP Registry gets server.json. */
export const ALWAYS_PUBLISHED = ["package.json", "server.json"];
/** The Dockerfile, what decides its build context, and what it copies into the image. */
export const IMAGE_INPUTS = [
  "Dockerfile",
  ".dockerignore",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "src/",
  "skills/",
];

const GLOB = /[*?[\]{}!]/;

/**
 * The paths whose change reaches users: a directory ends in "/". The npm part follows `files` of
 * the package.json given. A pattern other than a plain path or "<directory>/**" is refused: what it
 * covers would be a guess.
 */
export function shippingPaths(packageJson: { files?: unknown }): string[] {
  const files = packageJson.files;
  if (!Array.isArray(files) || files.length === 0)
    throw new Error('package.json has no "files": what npm packs is not stated');
  const paths: string[] = [];
  for (const pattern of files) {
    const directory = /^(.+?)\/\*\*(?:\/\*)?$/.exec(String(pattern));
    const path = directory ? directory[1] : String(pattern).replace(/\/$/, "");
    if (typeof pattern !== "string" || GLOB.test(path))
      throw new Error(`package.json "files" has a pattern this check cannot read: ${pattern}`);
    if (path === BUILD_OUTPUT) paths.push(...BUILD_INPUTS);
    else paths.push(directory ? `${path}/` : path);
  }
  return Array.from(new Set([...paths, ...ALWAYS_PUBLISHED, ...IMAGE_INPUTS]));
}

function under(path: string, shipping: string): boolean {
  if (shipping.endsWith("/")) return path.startsWith(shipping);
  return path === shipping || path.startsWith(`${shipping}/`);
}

function field(object: unknown, key: string): unknown {
  return typeof object === "object" && object !== null
    ? (object as Record<string, unknown>)[key]
    : undefined;
}

/**
 * A manifest with every place it states the version blanked, the places checkManifests compares:
 * "version" at the top, in package-lock.json's root package and in server.json's packages, and the
 * tag of server.json's image. What is left is what else changed.
 */
function withoutVersion(text: string): string {
  const manifest: unknown = JSON.parse(text);
  const blank = (object: unknown): void => {
    if (field(object, "version") !== undefined) (object as Record<string, unknown>).version = "";
  };
  blank(manifest);
  const packages = field(manifest, "packages");
  blank(field(packages, ""));
  for (const entry of Array.isArray(packages) ? packages : []) {
    blank(entry);
    const identifier = field(entry, "identifier");
    if (field(entry, "registryType") === "oci" && typeof identifier === "string")
      (entry as Record<string, unknown>).identifier = identifier.replace(/:[^:/]*$/, "");
  }
  return JSON.stringify(manifest);
}

function list(names: string[]): string {
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
    : names.join("");
}

/**
 * Passes when a file that ships differs between the last published version and the commit.
 * `manifests` are the version manifests at the commit, by path: one that differs from the tag's
 * only in its version does not count, or a bare version bump would pass.
 */
export function checkShips(changes: Source<Changes>, manifests: Record<string, string>): Check {
  const name = "Something that ships has changed since the last published version";
  const fail = (evidence: string): Check => ({ id: SHIPS_CHECK, name, pass: false, evidence });
  if (!changes.ok)
    return fail(
      `what changed since the last published version could not be read: ${changes.error}`,
    );
  const { base, files, cut, manifestsAtBase } = changes.value;
  let paths: string[];
  let versionOnly: string[];
  try {
    paths = shippingPaths(JSON.parse(manifests["package.json"]) as { files?: unknown });
    versionOnly = files
      .map((file) => file.filename)
      .filter(
        (path) =>
          VERSION_MANIFESTS.includes(path) &&
          manifestsAtBase[path] !== undefined &&
          withoutVersion(manifests[path]) === withoutVersion(manifestsAtBase[path]),
      );
  } catch (error) {
    return fail(`what ships could not be worked out: ${(error as Error).message}`);
  }
  const shipped = files
    .filter((file) =>
      [file.filename, file.previous_filename ?? file.filename].some((path) =>
        paths.some((shipping) => under(path, shipping)),
      ),
    )
    .map((file) => file.filename)
    .filter((path) => !versionOnly.includes(path));
  const count = `${files.length} file${files.length === 1 ? "" : "s"}`;
  if (shipped.length > 0) {
    const more = shipped.length > 5 ? ` and ${shipped.length - 5} more` : "";
    const of = cut ? `the first ${count} GitHub lists as changed` : `the ${count} changed`;
    const evidence = `${shipped.length} of ${of} since ${base} ship${shipped.length === 1 ? "s" : ""}: ${shipped.slice(0, 5).join(", ")}${more}`;
    return { id: SHIPS_CHECK, name, pass: true, evidence };
  }
  if (cut)
    return fail(
      `GitHub lists only the first ${count} changed since ${base} and none of them ships: the files beyond them cannot be read`,
    );
  const bumped = versionOnly.length > 0 ? `; ${list(versionOnly)} changed only in the version` : "";
  const others = paths.filter((path) => !versionOnly.includes(path));
  return fail(
    `Nothing that ships has changed since ${base}: ${count} changed, none under ${others.join(", ")}${bumped}`,
  );
}
