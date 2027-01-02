import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Check, RepoState } from "../../scripts/release/evaluate";
import { evaluate, renderReport } from "../../scripts/release/evaluate";
import { issueTitle } from "../../scripts/release/file";
import { collect, COMPARE_FILE_LIMIT, earlierFilings } from "../../scripts/release/prepare";
import type { ChangedFile } from "../../scripts/release/ships";
import {
  BUILD_INPUTS,
  BUILD_OUTPUT,
  IMAGE_INPUTS,
  SHIPS_CHECK,
  shippingPaths,
} from "../../scripts/release/ships";
import type { Routes, Sent } from "./fixtures";
import {
  COMPARE,
  fakeGitHub,
  json,
  MAIN,
  mainRoutes,
  PUBLISHED,
  readers,
  RELEASE_YML,
  REPO,
  text,
} from "./fixtures";

interface Comparison {
  status: string;
  total_commits: number;
  base_commit: { sha: string };
  files: ChangedFile[];
}

const repoFile = (name: string): string => readFileSync(resolve(__dirname, "../..", name), "utf8");

const changed = (...names: string[]): ChangedFile[] =>
  names.map((filename) => ({ filename, status: "modified" }));

/** Main on 2027-01-01 (3.1.38, npm at 3.1.36), with these files changed since v3.1.36 instead. */
function stateWith(files: ChangedFile[], change: Routes = {}): RepoState {
  const comparison = { ...json<Comparison>("compare-main.json"), files };
  const routes = { ...mainRoutes(), [COMPARE]: comparison, ...change };
  return collect(readers(routes), REPO, "main", MAIN);
}

function shipsCheck(state: RepoState): Check {
  const check = evaluate(state).checks.find((candidate) => candidate.id === SHIPS_CHECK);
  if (!check) throw new Error("the check did not run");
  return check;
}

function failedIds(state: RepoState): string[] {
  return evaluate(state)
    .checks.filter((check) => !check.pass)
    .map((check) => check.id);
}

/** What did not ship on 2027-01-02: agent definitions, workflows, scripts and their tests. */
const AGENT_WORK = json<Comparison>("compare-agents-only.json")
  .files.map((file) => file.filename)
  .filter((name) => /^(\.github|scripts|tests|docs)\//.test(name));

describe("what ships, as the repository's own files say", () => {
  const packageJson = JSON.parse(repoFile("package.json")) as {
    files: string[];
    scripts: Record<string, string>;
  };

  it("is the files of package.json with dist as its sources, the image's inputs and server.json", () => {
    expect(packageJson.files).toEqual([
      "dist/**/*",
      "skills/**/*",
      "README.md",
      "LICENSE",
      "NOTICE",
      "DATA-SOURCES.md",
    ]);
    expect(shippingPaths(packageJson)).toEqual([
      "src/",
      "tsconfig.json",
      "skills/",
      "README.md",
      "LICENSE",
      "NOTICE",
      "DATA-SOURCES.md",
      "package.json",
      "server.json",
      "Dockerfile",
      ".dockerignore",
      "package-lock.json",
    ]);
  });

  it("dist is built from src with tsconfig.json, and from nothing else", () => {
    const tsconfig = JSON.parse(repoFile("tsconfig.json")) as {
      include: string[];
      compilerOptions: { rootDir: string; outDir: string };
    };
    expect(packageJson.scripts.build).toBe("tsc -p tsconfig.json && cp src/data/*.json dist/data/");
    expect(packageJson.scripts.prepublishOnly).toBe("npm run clean && npm run build");
    expect(tsconfig.include).toEqual(["src"]);
    expect(tsconfig.compilerOptions).toMatchObject({ rootDir: "src", outDir: BUILD_OUTPUT });
    expect(BUILD_INPUTS).toEqual(["src/", "tsconfig.json"]);
  });

  it("the Dockerfile copies into the image exactly the inputs listed", () => {
    const copied = (repoFile("Dockerfile").match(/^COPY (?!--from).+$/gm) ?? []).reduce<string[]>(
      (all, line) => all.concat(line.split(/\s+/).slice(1, -1)),
      [],
    );
    const listed = IMAGE_INPUTS.map((path) => path.replace(/\/$/, "")).filter(
      (path) => path !== "Dockerfile" && path !== ".dockerignore",
    );
    expect(Array.from(new Set(copied)).sort()).toEqual(listed.sort());
    // The one COPY --from takes the build stage's dist, which is made from src.
    expect(repoFile("Dockerfile")).toContain("COPY --from=build /app/dist ./dist");
  });

  it("release.yml publishes the package, the image built from the Dockerfile, and server.json", () => {
    expect(RELEASE_YML).toContain("npm publish --provenance --access public");
    expect(RELEASE_YML).toMatch(/uses: docker\/build-push-action@\S+\n\s+with:\n\s+context: \.\n/);
    expect(RELEASE_YML).toContain("./mcp-publisher publish");
    expect(JSON.parse(repoFile("server.json"))).toHaveProperty("packages");
  });

  it("refuses a files list it cannot read instead of guessing what it covers", () => {
    expect(() => shippingPaths({})).toThrow('package.json has no "files"');
    expect(() => shippingPaths({ files: ["dist/*.js"] })).toThrow("cannot read: dist/*.js");
    expect(() => shippingPaths({ files: ["!dist/private"] })).toThrow("cannot read");
    expect(shippingPaths({ files: ["dist", "docs/"] }).slice(0, 3)).toEqual([
      "src/",
      "tsconfig.json",
      "docs",
    ]);
    const state = stateWith(changed("src/index.ts"), {
      [`repos/${REPO}/contents/package.json?ref=${MAIN}`]: text("package.json").replace(
        '"dist/**/*"',
        '"dist/*.js"',
      ),
    });
    expect(failedIds(state)).toEqual([SHIPS_CHECK]);
    expect(shipsCheck(state).evidence).toContain("what ships could not be worked out");
  });
});

describe("the ninth check: something that ships has changed", () => {
  it("main on 2027-01-02: 3.1.41 holds only agent and workflow work, so it is not ready", () => {
    // The comparison and the manifests are the recorded ones. The checks of cedb273 and its
    // changelog were not recorded, so only the ninth check is looked at here.
    const today = "cedb27349e3f080b2a523a4f990be3a24c110d46";
    const comparison = json<Comparison>("compare-agents-only.json");
    const routes: Routes = {
      [`repos/${REPO}/git/matching-refs/tags/v?per_page=100`]: [
        [...json<[]>("tags.json"), { ref: "refs/tags/v3.1.40" }],
      ],
      [`repos/${REPO}/compare/v3.1.40...${today}?per_page=1`]: comparison,
    };
    for (const name of ["package.json", "package-lock.json", "server.json"]) {
      routes[`repos/${REPO}/contents/${name}?ref=${today}`] = text(`v3.1.41/${name}`);
      routes[`repos/${REPO}/contents/${name}?ref=${comparison.base_commit.sha}`] = text(
        `v3.1.40/${name}`,
      );
    }
    const npm = [...json<string[]>("npm-versions.json"), "3.1.40"];
    const result = evaluate(collect(readers(routes, npm), REPO, "main", today));
    expect(result.version).toBe("3.1.41");
    expect(result.lastPublished).toBe("3.1.40");
    expect(result.ready).toBe(false);
    expect(comparison.files).toHaveLength(24);
    const check = result.checks[8];
    expect(check).toMatchObject({ id: SHIPS_CHECK, pass: false });
    expect(check.evidence).toBe(
      "Nothing that ships has changed since v3.1.40: 24 files changed, none under src/, tsconfig.json, skills/, README.md, LICENSE, NOTICE, DATA-SOURCES.md, Dockerfile, .dockerignore; package-lock.json, package.json and server.json changed only in the version",
    );
    expect(renderReport(result)).toContain(`\n\n${check.evidence}.\n\n| Check |`);
  });

  it("only workflow, script and test files changed: not ready, 8 of 9, and it says why", () => {
    expect(AGENT_WORK).toHaveLength(20);
    const state = stateWith(changed(...AGENT_WORK));
    const result = evaluate(state);
    expect(failedIds(state)).toEqual([SHIPS_CHECK]);
    expect(result.ready).toBe(false);
    expect(result.headline).toBe(
      "Not ready: v3.1.38 at 1a6742b. Failed: Something that ships has changed since the last published version",
    );
    const sentence =
      "Nothing that ships has changed since v3.1.36: 20 files changed, none under src/, tsconfig.json, skills/, README.md, LICENSE, NOTICE, DATA-SOURCES.md, package.json, server.json, Dockerfile, .dockerignore, package-lock.json";
    expect(result.checks[8].evidence).toBe(sentence);
    const report = renderReport(result);
    expect(report).toContain("in orad86/ai-aero-tools: 8 of 9 checks passed.");
    expect(report).toContain(`\n\n${sentence}.\n\n`);
    expect(report).toContain(
      `| Something that ships has changed since the last published version | FAIL | ${sentence} |`,
    );
  });

  it("a file under src/ changed", () => {
    const state = stateWith(changed(...AGENT_WORK, "src/tools/weather/get-metar-taf/logic.ts"));
    expect(failedIds(state)).toEqual([]);
    expect(evaluate(state).ready).toBe(true);
    expect(shipsCheck(state).evidence).toBe(
      "1 of the 21 files changed since v3.1.36 ships: src/tools/weather/get-metar-taf/logic.ts",
    );
  });

  it("a file under skills/ changed", () => {
    const state = stateWith(changed(...AGENT_WORK, "skills/aero-tools/SKILL.md"));
    expect(failedIds(state)).toEqual([]);
    expect(shipsCheck(state).evidence).toContain("ships: skills/aero-tools/SKILL.md");
  });

  it("only README.md changed", () => {
    const state = stateWith(changed("README.md"));
    expect(failedIds(state)).toEqual([]);
    expect(shipsCheck(state).evidence).toBe(
      "1 of the 1 file changed since v3.1.36 ships: README.md",
    );
  });

  it("a file whose name only starts like one that ships does not count", () => {
    const state = stateWith(changed("README.md.bak", "src-old/a.ts", "docs/src/a.ts", "LICENSES"));
    expect(failedIds(state)).toEqual([SHIPS_CHECK]);
  });

  it("only the version lines changed: a bare bump ships nothing", () => {
    const bump = changed("CHANGELOG.md", "package-lock.json", "package.json", "server.json");
    const state = stateWith(bump);
    expect(failedIds(state)).toEqual([SHIPS_CHECK]);
    expect(shipsCheck(state).evidence).toBe(
      "Nothing that ships has changed since v3.1.36: 4 files changed, none under src/, tsconfig.json, skills/, README.md, LICENSE, NOTICE, DATA-SOURCES.md, Dockerfile, .dockerignore; package-lock.json, package.json and server.json changed only in the version",
    );
  });

  it("a manifest that changed in more than its version ships", () => {
    const before = (name: string, from: string, to: string): Routes => {
      const path = `repos/${REPO}/contents/${name}?ref=${PUBLISHED}`;
      const recorded = String(mainRoutes()[path]);
      expect(recorded).toContain(from);
      return { [path]: recorded.replace(from, to) };
    };
    const bump = changed("package-lock.json", "package.json", "server.json");
    const dependency = stateWith(bump, before("package.json", '"zod": "', '"zod": "0'));
    expect(failedIds(dependency)).toEqual([]);
    expect(shipsCheck(dependency).evidence).toBe(
      "1 of the 3 files changed since v3.1.36 ships: package.json",
    );
    const registry = stateWith(bump, before("server.json", '"runtimeHint": "npx"', '"x": 1'));
    expect(shipsCheck(registry).evidence).toContain("ships: server.json");
    // An image that moved, not only its tag.
    const image = stateWith(bump, before("server.json", "ghcr.io/orad86/", "ghcr.io/other/"));
    expect(shipsCheck(image).evidence).toContain("ships: server.json");
    // A manifest that is new has no earlier version to differ from only by the version.
    const added = stateWith([{ filename: "server.json", status: "added" }]);
    expect(shipsCheck(added).evidence).toContain("ships: server.json");
  });

  it("a file moved out of src/ ships: what it was is gone from the package", () => {
    const moved = {
      filename: "scripts/old.ts",
      status: "renamed",
      previous_filename: "src/old.ts",
    };
    const state = stateWith([moved]);
    expect(failedIds(state)).toEqual([]);
    expect(shipsCheck(state).evidence).toContain("ships: scripts/old.ts");
  });

  it("names five of the files that ship and counts the rest", () => {
    const names = Array.from({ length: 7 }, (_, n) => `src/utils/f${n}.ts`);
    expect(shipsCheck(stateWith(changed("docs/agents.md", ...names))).evidence).toBe(
      "7 of the 8 files changed since v3.1.36 ship: src/utils/f0.ts, src/utils/f1.ts, src/utils/f2.ts, src/utils/f3.ts, src/utils/f4.ts and 2 more",
    );
  });
});

describe("the ninth check: what cannot be read fails it", () => {
  const TAGS = `repos/${REPO}/git/matching-refs/tags/v?per_page=100`;
  const shipping = changed("src/index.ts");

  it("the tag of the last published version is missing", () => {
    const tags = [json<Array<{ ref: string }>>("tags.json").filter((t) => !t.ref.endsWith("36"))];
    const state = stateWith(shipping, { [TAGS]: tags });
    expect(failedIds(state)).toEqual([SHIPS_CHECK]);
    expect(evaluate(state).ready).toBe(false);
    expect(shipsCheck(state).evidence).toBe(
      "what changed since the last published version could not be read: npm's latest version is 3.1.36 and the tag v3.1.36 does not exist",
    );
  });

  it("the tags or npm cannot be read", () => {
    const noTags = stateWith(shipping, { [TAGS]: new Error("gh api tags: HTTP 502") });
    expect(failedIds(noTags)).toEqual(["no-tag", SHIPS_CHECK]);
    expect(shipsCheck(noTags).evidence).toContain("the tags could not be read: gh api tags");
    const routes = { ...mainRoutes(), [COMPARE]: { status: "ahead", files: shipping } };
    const noNpm = collect(readers(routes, new Error("npm view: ETIMEDOUT")), REPO, "main", MAIN);
    expect(shipsCheck(noNpm).evidence).toContain("npm could not be read: npm view: ETIMEDOUT");
    const empty = collect(readers(routes, []), REPO, "main", MAIN);
    expect(shipsCheck(empty)).toMatchObject({ pass: false });
    expect(shipsCheck(empty).evidence).toContain("npm has no version of the package");
  });

  it("the comparison cannot be read", () => {
    const state = stateWith(shipping, { [COMPARE]: new Error(`gh api ${COMPARE}: HTTP 502`) });
    expect(failedIds(state)).toEqual([SHIPS_CHECK]);
    expect(evaluate(state).ready).toBe(false);
    expect(shipsCheck(state).evidence).toBe(
      `what changed since the last published version could not be read: gh api ${COMPARE}: HTTP 502`,
    );
    const noFiles = stateWith(shipping, { [COMPARE]: { status: "ahead" } });
    expect(shipsCheck(noFiles).evidence).toContain("has no list of files");
  });

  it("the tag is not an ancestor of the commit: the files listed would not be the difference", () => {
    const comparison = { ...json<Comparison>("compare-main.json"), status: "diverged" };
    const state = stateWith(shipping, { [COMPARE]: { ...comparison, files: shipping } });
    expect(failedIds(state)).toEqual([SHIPS_CHECK]);
    expect(shipsCheck(state).evidence).toContain("v3.1.36 is not an ancestor of the commit");
  });

  it("a manifest cannot be read at the tag: its change is not assumed to be the version", () => {
    const routes = mainRoutes();
    delete routes[`repos/${REPO}/contents/server.json?ref=${PUBLISHED}`];
    const state = collect(readers(routes), REPO, "main", MAIN);
    expect(failedIds(state)).toEqual([SHIPS_CHECK]);
    expect(shipsCheck(state).evidence).toContain(
      `contents/server.json?ref=${PUBLISHED}: Not Found`,
    );
  });
});

describe("the ninth check: more files changed than GitHub lists", () => {
  // GitHub lists at most 300 files of a comparison, all with the first page: v3.0.0...cedb273
  // changed 406 files ("git diff --name-only" counts them) and the recorded answer holds 300.
  const overLimit = json<Comparison>("compare-over-limit.json");

  it("the recorded answer stops at the limit", () => {
    expect(overLimit.files).toHaveLength(COMPARE_FILE_LIMIT);
    expect(overLimit.total_commits).toBe(119);
  });

  it("a file that ships among those listed is enough, and the evidence says the list is cut", () => {
    const state = stateWith(overLimit.files);
    expect(state.changes).toMatchObject({ ok: true, value: { cut: true } });
    expect(failedIds(state)).toEqual([]);
    expect(shipsCheck(state).evidence).toMatch(
      /^\d+ of the first 300 files GitHub lists as changed since v3\.1\.36 ship: .+ and \d+ more$/,
    );
  });

  it("no file that ships among those listed: the rest is unread, so it is not ready", () => {
    // The file that ships would be the 301st, which GitHub does not return on any page.
    const listed = Array.from(
      { length: COMPARE_FILE_LIMIT },
      (_, n) => `tests/fixtures/f${n}.json`,
    );
    const state = stateWith(changed(...listed));
    expect(failedIds(state)).toEqual([SHIPS_CHECK]);
    expect(evaluate(state).ready).toBe(false);
    expect(shipsCheck(state).evidence).toBe(
      "GitHub lists only the first 300 files changed since v3.1.36 and none of them ships: the files beyond them cannot be read",
    );
  });

  it("one file under the limit is a whole list", () => {
    const listed = Array.from({ length: COMPARE_FILE_LIMIT - 1 }, (_, n) => `tests/f${n}.json`);
    const state = stateWith(changed(...listed));
    expect(state.changes).toMatchObject({ ok: true, value: { cut: false } });
    expect(shipsCheck(state).evidence).toContain("Nothing that ships has changed since v3.1.36");
  });
});

describe("earlierFilings: what an earlier run filed is left alone", () => {
  const RELEASES = `repos/${REPO}/releases?per_page=100`;
  const ISSUES = `repos/${REPO}/issues?labels=release&state=open&per_page=100`;
  const result = evaluate(stateWith(changed(...AGENT_WORK)));
  const draft = { id: 77, tag_name: "v3.1.38", draft: true, html_url: "https://example/draft" };
  const issue = { number: 130, title: issueTitle("3.1.38"), html_url: "https://example/130" };

  it("names the draft release and the open issue of the version, and sends nothing", () => {
    const sent: Sent[] = [];
    const other = { number: 125, title: issueTitle("3.1.36"), html_url: "https://example/125" };
    const routes = {
      [RELEASES]: [[draft, ...json<[]>("releases.json")]],
      [ISSUES]: [[other, issue]],
    };
    expect(earlierFilings(fakeGitHub(routes, sent), result)).toEqual([
      "An earlier run filed the draft release v3.1.38: https://example/draft",
      "An earlier run opened the issue #130: https://example/130",
      "Nothing of this was closed or deleted: that is the owner's to do.",
    ]);
    expect(sent).toEqual([]);
  });

  it("says nothing when there is neither", () => {
    const published = { ...draft, draft: false };
    const routes = { [RELEASES]: [[published, ...json<[]>("releases.json")]], [ISSUES]: [[]] };
    expect(earlierFilings(fakeGitHub(routes), result)).toEqual([]);
  });

  it("says so when it could not look", () => {
    expect(earlierFilings(fakeGitHub({ [RELEASES]: [[draft]] }), result)).toEqual([
      "An earlier run filed the draft release v3.1.38: https://example/draft",
      'Whether an issue "Release v3.1.38 is ready to publish" is open could not be read.',
      "Nothing of this was closed or deleted: that is the owner's to do.",
    ]);
  });
});
