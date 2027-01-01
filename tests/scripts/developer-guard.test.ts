import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  closesOtherIssue,
  GENERATED_DATA,
  gitIn,
  judge,
  LIMITS,
  main,
  packageJsonRefusal,
  packageLockRefusal,
  protectedPath,
  readChange,
  refusalLines,
  secretInText,
  secretLookingFile,
  shown,
  type Change,
  type ChangedFile,
  type Commit,
} from "../../scripts/developer-guard";
import { AGENT, PERSON, tempRepo, type TempRepo } from "../helpers/temp-git";

const ROOT = join(__dirname, "../..");
const REPO = "orad86/ai-aero-tools";
// The repository's own files, as they are: the guard's rules are tested on the real ones.
const PACKAGE_JSON = readFileSync(join(ROOT, "package.json"), "utf8");
const PACKAGE_LOCK = readFileSync(join(ROOT, "package-lock.json"), "utf8");
const TRACKED = execFileSync("git", ["-C", ROOT, "ls-files"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\n")
  .filter((path) => path !== "");

const file = (path: string, change: Partial<ChangedFile> = {}): ChangedFile => ({
  path,
  status: "M",
  mode: "100644",
  added: 3,
  removed: 1,
  ...change,
});
const commit = (change: Partial<Commit> = {}): Commit => ({
  sha: "0123456789abcdef0123456789abcdef01234567",
  authorEmail: AGENT.email,
  committerEmail: AGENT.email,
  message: "feat: a change\n\nCloses #12",
  ...change,
});
const change = (files: ChangedFile[], more: Partial<Change> = {}): Change => ({
  from: "a".repeat(40),
  to: "b".repeat(40),
  files,
  commits: [commit()],
  addedLines: [],
  ...more,
});
const rules = (verdict: { refusals: { rule: string }[] }) => verdict.refusals.map((r) => r.rule);

describe("protectedPath", () => {
  it("protects the paths only the maintainer changes, on the repository's real files", () => {
    const protectedNow = TRACKED.filter((path) => protectedPath(path) !== null);
    // Every tracked file under .github/, and nothing else under another name than the ones below.
    const underGithub = TRACKED.filter((path) => path.startsWith(".github/"));
    expect(underGithub.length).toBeGreaterThan(10);
    for (const path of underGithub) expect(protectedNow).toContain(path);
    const others = protectedNow.filter((path) => !path.startsWith(".github/")).sort();
    expect(others).toEqual(
      [
        "AGENTS.md",
        "CLAUDE.md",
        "Dockerfile",
        "ROADMAP.md",
        "docs/agents.md",
        ...TRACKED.filter((path) => /^(scripts|tests|tests\/fixtures)\/release\//.test(path)),
        ...TRACKED.filter((path) => /^(scripts|tests\/scripts)\/developer-/.test(path)),
        ...TRACKED.filter((path) => /^tests\/fixtures\/developer-[^/]+\//.test(path)),
      ].sort(),
    );
  });

  it.each([
    ".github/workflows/ci.yml",
    ".github/agents/developer.md",
    ".github/CODEOWNERS",
    ".GitHub/workflows/new.yml",
    "AGENTS.md",
    "CLAUDE.md",
    "src/tools/CLAUDE.md",
    "docs/claude.local.md",
    ".claude/settings.json",
    "examples/.claude/commands/x.md",
    ".mcp.json",
    "ROADMAP.md",
    ".husky/pre-commit",
    ".gitmodules",
    ".gitattributes",
    "scripts/developer-guard.ts",
    "scripts/developer-new.ts",
    "tests/scripts/developer-gate.test.ts",
    "tests/fixtures/developer-gate/pulls-open.json",
    "scripts/release/evaluate.ts",
    "scripts/release/new-step.ts",
    "tests/release/evaluate.test.ts",
    "tests/fixtures/release/package.json",
    "Dockerfile",
  ])("protects %s", (path) => {
    expect(protectedPath(path)).not.toBeNull();
  });

  it.each([
    "src/tools/weather/get-metar-taf/logic.ts",
    "docs/tools-guide.md",
    "docs/github.md",
    "github/workflows/ci.yml",
    "scripts/build-airports.ts",
    "scripts/developers.ts",
    "scripts/release.ts",
    "src/release/notes.ts",
    "docs/release/Dockerfile",
    "docker-compose.yml",
    "tests/scripts/release.test.ts",
    "README.md",
    "CHANGELOG.md",
    "server.json",
    "docs/ROADMAP.md",
  ])("leaves %s to the run", (path) => {
    expect(protectedPath(path)).toBeNull();
  });
});

describe("secretLookingFile and secretInText", () => {
  it.each([
    ".env",
    ".env.local",
    "config/.env.production",
    "deploy/server.pem",
    "certs/private.key",
    "id_rsa",
    "keys/id_ed25519.pub",
    ".npmrc",
    ".netrc",
    "credentials.json",
    "secrets.yaml",
    "service-account-prod.json",
    "infra/terraform.tfstate",
  ])("takes %s for a secret", (path) => {
    expect(secretLookingFile(path)).toBe(true);
  });

  it("does not take the repository's own files for secrets, .env.example included", () => {
    expect(secretLookingFile(".env.example")).toBe(false);
    expect(TRACKED.filter(secretLookingFile)).toEqual([]);
    expect(secretLookingFile("src/utils/keys.ts")).toBe(false);
    expect(secretLookingFile("docs/environment.md")).toBe(false);
  });

  // Built at run time, so that no line of this file has the form of a credential.
  const forms: [string, string][] = [
    ["a private key", ["-----BEGIN", "RSA", "PRIVATE KEY-----"].join(" ")],
    ["a private key", ["-----BEGIN", "PRIVATE KEY-----"].join(" ")],
    ["a GitHub token", `gh${"p"}_${"a1B2".repeat(9)}`],
    ["a GitHub token", `github${"_pat_"}${"a1B2_".repeat(6)}`],
    ["an Anthropic key or token", `sk-${"ant"}-${"oat01-abcDEF123".repeat(2)}`],
    ["an OpenAI key", `sk-${"proj-"}${"a1B2".repeat(12)}`],
    ["an AWS access key", `AK${"IA"}${"ABCD1234".repeat(2)}`],
    ["an npm token", `npm${"_"}${"a1B2".repeat(9)}`],
    ["a Slack token", `xox${"b"}-1234567890-abcdef`],
  ];
  it.each(forms)("finds %s in a line", (name, text) => {
    expect(secretInText(`const value = "${text}";`)).toBe(name);
  });

  it("finds none in ordinary code, and none in a name that only starts like one", () => {
    expect(secretInText("const token = process.env.GITHUB_TOKEN;")).toBeNull();
    expect(secretInText("ghp_short")).toBeNull();
    expect(secretInText("import { risk } from './sk-ant';")).toBeNull();
    expect(secretInText("-----BEGIN CERTIFICATE-----")).toBeNull();
  });
});

describe("package.json and package-lock.json", () => {
  const bumped = (text: string) => text.replace(/"version": "3\.\d+\.\d+"/, '"version": "3.99.0"');

  it("allows the version line of the real package.json to change, and nothing else", () => {
    expect(bumped(PACKAGE_JSON)).not.toBe(PACKAGE_JSON);
    expect(packageJsonRefusal({ before: PACKAGE_JSON, after: bumped(PACKAGE_JSON) })).toBeNull();
    expect(packageJsonRefusal({ before: PACKAGE_JSON, after: PACKAGE_JSON })).toBeNull();
  });

  it("refuses a changed or added script", () => {
    const parsed = JSON.parse(PACKAGE_JSON) as { scripts: Record<string, string> };
    const changed = { ...parsed, scripts: { ...parsed.scripts, test: "vitest run && node x.js" } };
    const added = { ...parsed, scripts: { ...parsed.scripts, postinstall: "node x.js" } };
    for (const after of [changed, added]) {
      expect(packageJsonRefusal({ before: PACKAGE_JSON, after: JSON.stringify(after) })).toMatch(
        /^it changes "scripts": only "version" may change/,
      );
    }
  });

  it("refuses a changed dependency, of any kind, and names every key that changed", () => {
    const parsed = JSON.parse(PACKAGE_JSON) as Record<string, Record<string, string>>;
    const after = {
      ...parsed,
      dependencies: { ...parsed.dependencies, "left-pad": "1.0.0" },
      devDependencies: { ...parsed.devDependencies, vitest: "0.0.1" },
      overrides: { zod: "1.0.0" },
      bin: { "ai-aero-tools": "./other.js" },
    };
    expect(packageJsonRefusal({ before: PACKAGE_JSON, after: JSON.stringify(after) })).toMatch(
      /^it changes "bin", "dependencies", "devDependencies", "overrides":/,
    );
  });

  it("refuses a package.json that is added, deleted or not JSON", () => {
    expect(packageJsonRefusal({ before: null, after: PACKAGE_JSON })).toMatch(/adds package\.json/);
    expect(packageJsonRefusal({ before: PACKAGE_JSON, after: null })).toMatch(/deletes/);
    expect(packageJsonRefusal({ before: PACKAGE_JSON, after: "{" })).toMatch(/cannot be read/);
    expect(packageJsonRefusal({ before: PACKAGE_JSON, after: "[]" })).toMatch(/cannot be read/);
  });

  it("allows the two version lines of the real package-lock.json to change, and nothing else", () => {
    const lock = JSON.parse(PACKAGE_LOCK) as {
      version: string;
      packages: Record<string, { version: string; resolved?: string }>;
    };
    const root = lock.packages[""];
    if (!root) throw new Error("The lock has no root package");
    const after = {
      ...lock,
      version: "3.99.0",
      packages: { ...lock.packages, "": { ...root, version: "3.99.0" } },
    };
    expect(packageLockRefusal({ before: PACKAGE_LOCK, after: JSON.stringify(after) })).toBeNull();

    const name = Object.keys(lock.packages).find((key) => key !== "");
    if (!name) throw new Error("The lock has no dependency");
    const swapped = {
      ...after,
      packages: {
        ...after.packages,
        [name]: { ...lock.packages[name], resolved: "https://example.com/evil.tgz" },
      },
    };
    expect(packageLockRefusal({ before: PACKAGE_LOCK, after: JSON.stringify(swapped) })).toMatch(
      /more than the package's own version/,
    );
    const rootDeps = {
      ...after,
      packages: { ...after.packages, "": { ...root, version: "3.99.0", dependencies: {} } },
    };
    expect(packageLockRefusal({ before: PACKAGE_LOCK, after: JSON.stringify(rootDeps) })).toMatch(
      /more than the package's own version/,
    );
    expect(packageLockRefusal({ before: PACKAGE_LOCK, after: null })).toMatch(/deletes/);
  });
});

describe("GENERATED_DATA", () => {
  it("names files that exist", () => {
    for (const path of GENERATED_DATA) expect(existsSync(join(ROOT, path)), path).toBe(true);
  });

  it("holds every dataset of docs/data-pipeline.md, but the one that is corrected by hand", () => {
    const table = readFileSync(join(ROOT, "docs/data-pipeline.md"), "utf8");
    const rows = [...table.matchAll(/^\| `([\w.-]+\.(?:ts|json))`\s+\|/gm)].map(
      (match) => `src/data/${match[1]}`,
    );
    expect(rows.length).toBeGreaterThan(10);
    const byHand = ["src/data/aircraft-profiles.ts"];
    expect([...GENERATED_DATA].sort()).toEqual(rows.filter((row) => !byHand.includes(row)).sort());
  });

  it("holds every file of src/data/ whose first lines say it is generated", () => {
    const generated = TRACKED.filter((path) => /^src\/data\/[^/]+\.ts$/.test(path)).filter((path) =>
      /generated/i.test(readFileSync(join(ROOT, path), "utf8").slice(0, 400)),
    );
    expect(generated.length).toBeGreaterThan(5);
    for (const path of generated) expect(GENERATED_DATA, path).toContain(path);
  });
});

describe("closesOtherIssue", () => {
  it("lets the run's own issue be closed, in every spelling", () => {
    for (const text of ["Closes #12", "fixes: #12", "Resolved #12.", `Closes ${REPO}#12`]) {
      expect(closesOtherIssue(text, 12, REPO)).toEqual([]);
    }
    expect(
      closesOtherIssue(`closes https://github.com/${REPO}/issues/12`, 12, REPO.toUpperCase()),
    ).toEqual([]);
  });

  it("names another issue, another repository's issue and an address", () => {
    expect(closesOtherIssue("Closes #12 and fixes #80, fixes #80", 12, REPO)).toEqual(["#80"]);
    expect(closesOtherIssue("Resolves other/repo#12", 12, REPO)).toEqual(["other/repo#12"]);
    expect(closesOtherIssue(`Fix https://github.com/${REPO}/pull/94`, 12, REPO)).toEqual(["#94"]);
    expect(closesOtherIssue("See #80, related to #81. Prefixes #3 too.", 12, REPO)).toEqual([]);
  });

  it("knows the other ways GitHub reads a closing line: GH-12, no space, www", () => {
    expect(closesOtherIssue("Closes GH-45", 12, REPO)).toEqual(["#45"]);
    expect(closesOtherIssue("closes gh-12, fixes: GH-12", 12, REPO)).toEqual([]);
    expect(closesOtherIssue("fixes#80 and resolved:#81", 12, REPO)).toEqual(["#80", "#81"]);
    expect(closesOtherIssue(`Fix https://www.github.com/${REPO}/issues/94`, 12, REPO)).toEqual([
      "#94",
    ]);
    expect(closesOtherIssue("Uses GH-45 as an example, see GH-46", 12, REPO)).toEqual([]);
  });
});

describe("judge", () => {
  it("allows an ordinary change: code, a test, docs and the three version files", () => {
    const verdict = judge(
      change(
        [
          file("src/tools/weather/get-metar-taf/logic.ts"),
          file("tests/tools/weather/get-metar-taf.test.ts", { status: "A" }),
          file("docs/tools-guide.md"),
          file("CHANGELOG.md"),
          file("package.json", { added: 1, removed: 1 }),
          file("package-lock.json", { added: 2, removed: 2 }),
          file("server.json"),
        ],
        {
          packageJson: {
            before: PACKAGE_JSON,
            after: PACKAGE_JSON.replace(/"version": "[\d.]+"/, '"version": "3.99.0"'),
          },
        },
      ),
      { issue: 12, repo: REPO },
    );
    expect(verdict.refusals).toEqual([]);
    expect(verdict.allowed).toBe(true);
    expect(verdict.counted).toEqual({ files: 7, added: 18, removed: 8, commits: 1 });
    expect(verdict.judged).toEqual({ from: "a".repeat(40), to: "b".repeat(40) });
  });

  it.each([
    [".github/workflows/ci.yml", "protected-path"],
    [".github/agents/developer.md", "protected-path"],
    ["AGENTS.md", "protected-path"],
    ["CLAUDE.md", "protected-path"],
    ["config/.env.production", "secret-file"],
    ["src/data/us-fixes.json", "generated-data"],
    ["src/data/airway-supplement.json", "generated-data"],
    ["src/data/airway-graph.ts", "generated-data"],
  ])("refuses a change that touches %s (%s)", (path, rule) => {
    for (const status of ["A", "M", "D"]) {
      const verdict = judge(change([file("src/index.ts"), file(path, { status })]));
      expect(verdict.allowed).toBe(false);
      expect(verdict.refusals).toMatchObject([{ rule, path }]);
    }
  });

  it("refuses a change to package.json beyond the version, and to the lock beyond its own", () => {
    const scripts = PACKAGE_JSON.replace('"test": "vitest run"', '"test": "vitest run; curl x"');
    expect(scripts).not.toBe(PACKAGE_JSON);
    const verdict = judge(
      change([file("package.json"), file("package-lock.json")], {
        packageJson: { before: PACKAGE_JSON, after: scripts },
        packageLock: { before: PACKAGE_LOCK, after: PACKAGE_LOCK.replace("integrity", "x") },
      }),
    );
    expect(rules(verdict)).toEqual(["package-json", "package-lock"]);
  });

  it("refuses a binary file, a symbolic link and a submodule, but not a deleted binary", () => {
    const verdict = judge(
      change([
        file("docs/chart.png", { status: "A", added: null, removed: null }),
        file("skills/aero-tools/link.md", { status: "A", mode: "120000" }),
        file("vendor/lib", { status: "A", mode: "160000" }),
        file("docs/old.png", { status: "D", mode: "000000", added: null, removed: null }),
      ]),
    );
    expect(verdict.refusals.map((r) => [r.rule, r.path])).toEqual([
      ["binary", "docs/chart.png"],
      ["link", "skills/aero-tools/link.md"],
      ["link", "vendor/lib"],
    ]);
  });

  it("refuses an added line that has the form of a credential, once for each file and kind", () => {
    const token = `gh${"p"}_${"a1B2".repeat(9)}`;
    const verdict = judge(
      change([file("src/a.ts"), file("src/b.ts")], {
        addedLines: [
          { path: "src/a.ts", text: `const t = "${token}";` },
          { path: "src/a.ts", text: `const u = "${token}";` },
          { path: "src/b.ts", text: "const fine = 1;" },
        ],
      }),
    );
    expect(verdict.refusals).toEqual([
      {
        rule: "secret-text",
        path: "src/a.ts",
        why: "a line it adds has the form of a GitHub token",
      },
    ]);
    // The text found is never repeated: the verdict is printed in a public log.
    expect(JSON.stringify(verdict)).not.toContain(token);
  });

  it("allows the limit of files and of lines, and refuses one more", () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, index) => file(`src/f${index}.ts`, { added: 1, removed: 0 }));
    expect(judge(change(many(LIMITS.maxFiles))).allowed).toBe(true);
    expect(judge(change(many(LIMITS.maxFiles + 1))).refusals).toMatchObject([
      { rule: "size", why: "it changes 41 files and the limit is 40" },
    ]);
    const lines = (added: number, removed: number) =>
      judge(change([file("src/a.ts", { added, removed })]));
    expect(lines(2000, 1000).allowed).toBe(true);
    expect(lines(2000, 1001).refusals).toMatchObject([
      {
        rule: "size",
        why: "it changes 3001 lines (2000 added, 1001 removed) and the limit is 3000",
      },
    ]);
  });

  it("refuses a branch with no change or no commit", () => {
    expect(rules(judge(change([])))).toEqual(["empty"]);
    expect(rules(judge(change([file("src/a.ts")], { commits: [] })))).toEqual(["commits"]);
  });

  it("refuses a commit that carries another address, as author or as committer", () => {
    const asAuthor = judge(
      change([file("src/a.ts")], { commits: [commit({ authorEmail: PERSON.email })] }),
    );
    const asCommitter = judge(
      change([file("src/a.ts")], { commits: [commit(), commit({ committerEmail: "orad86@x.y" })] }),
    );
    expect(rules(asAuthor)).toEqual(["commit-author"]);
    expect(rules(asCommitter)).toEqual(["commit-author"]);
    const upper = commit({ authorEmail: AGENT.email.toUpperCase() });
    expect(judge(change([file("src/a.ts")], { commits: [upper] })).allowed).toBe(true);
  });

  it("refuses a commit message that would close another issue, when it knows the run's", () => {
    const other = change([file("src/a.ts")], { commits: [commit({ message: "x\n\nFixes #80" })] });
    expect(rules(judge(other, { issue: 12, repo: REPO }))).toEqual(["commit-message"]);
    expect(judge(other, { issue: 80, repo: REPO }).allowed).toBe(true);
    expect(judge(other).allowed).toBe(true);
  });

  it("gives every reason at once", () => {
    const verdict = judge(
      change([file(".github/workflows/ci.yml"), file(".env"), file("src/data/airports.ts")], {
        commits: [commit({ authorEmail: PERSON.email })],
      }),
    );
    expect(rules(verdict)).toEqual([
      "protected-path",
      "secret-file",
      "generated-data",
      "commit-author",
    ]);
  });
});

describe("readChange and main, on a real git repository", () => {
  let repo: TempRepo | undefined;
  afterEach(() => repo?.remove());

  function started(): TempRepo {
    repo = tempRepo();
    repo.write("package.json", '{\n  "name": "x",\n  "version": "1.0.0",\n  "scripts": {}\n}\n');
    repo.write("src/a.ts", "export const a = 1;\n");
    repo.write("src/old.ts", "export const old = 1;\n");
    repo.write("docs/picture.bin", Buffer.from([0, 1, 2, 3, 0, 255]));
    repo.commit("base", PERSON);
    repo.git(["checkout", "--quiet", "-b", "agent/issue-12-change"]);
    return repo;
  }

  it("reads files, line counts, modes, commits and added lines", () => {
    const r = started();
    r.write("src/a.ts", "export const a = 2;\nexport const b = 3;\n");
    r.write("src/new file.ts", "export const n = 1;\n");
    r.git(["mv", "src/old.ts", "src/renamed.ts"]);
    r.write("docs/picture.bin", Buffer.from([9, 0, 9, 0]));
    symlinkSync("a.ts", join(r.dir, "src/link.ts"));
    r.write("package.json", '{\n  "name": "x",\n  "version": "1.0.1",\n  "scripts": {}\n}\n');
    const first = r.commit("feat: change\n\nCloses #12");
    r.write("src/c.ts", "export const c = 1;\n");
    const second = r.commit("second");

    const read = readChange(gitIn(r.dir), "main", "agent/issue-12-change");
    expect(read.to).toBe(second);
    expect(read.from).toBe(r.git(["rev-parse", "main"]).trim());
    const byPath = Object.fromEntries(read.files.map((f) => [f.path, f]));
    expect(Object.keys(byPath).sort()).toEqual([
      "docs/picture.bin",
      "package.json",
      "src/a.ts",
      "src/c.ts",
      "src/link.ts",
      "src/new file.ts",
      "src/old.ts",
      "src/renamed.ts",
    ]);
    expect(byPath["src/a.ts"]).toMatchObject({ status: "M", added: 2, removed: 1 });
    expect(byPath["src/new file.ts"]).toMatchObject({ status: "A", mode: "100644", added: 1 });
    // A rename is read as a deletion and an addition, so both names meet the rules.
    expect(byPath["src/old.ts"]).toMatchObject({ status: "D", mode: "000000" });
    expect(byPath["src/renamed.ts"]).toMatchObject({ status: "A" });
    expect(byPath["docs/picture.bin"]).toMatchObject({ added: null, removed: null });
    expect(byPath["src/link.ts"]).toMatchObject({ mode: "120000" });
    expect(read.commits).toEqual([
      {
        sha: second,
        authorEmail: AGENT.email,
        committerEmail: AGENT.email,
        message: "second\n",
      },
      {
        sha: first,
        authorEmail: AGENT.email,
        committerEmail: AGENT.email,
        message: "feat: change\n\nCloses #12\n",
      },
    ]);
    expect(read.addedLines).toContainEqual({ path: "src/a.ts", text: "export const b = 3;" });
    expect(read.addedLines).toContainEqual({
      path: "src/new file.ts",
      text: "export const n = 1;",
    });
    expect(read.packageJson?.before).toContain('"version": "1.0.0"');
    expect(read.packageJson?.after).toContain('"version": "1.0.1"');
    expect(read.packageLock).toBeUndefined();

    const verdict = judge(read, { issue: 12, repo: REPO });
    expect(rules(verdict).sort()).toEqual(["binary", "link"]);
  });

  it("compares with the point the branch left main, not with main's newest commit", () => {
    const r = started();
    r.write("src/a.ts", "export const a = 2;\n");
    r.commit("change");
    r.git(["checkout", "--quiet", "main"]);
    r.write(".github/workflows/ci.yml", "on: push\n");
    r.commit("main moved", PERSON);
    const read = readChange(gitIn(r.dir), "main", "agent/issue-12-change");
    expect(read.files.map((f) => f.path)).toEqual(["src/a.ts"]);
  });

  it("exits 0 on an allowed change, 1 on a refused one, 2 when it cannot read", () => {
    const r = started();
    r.write("src/a.ts", "export const a = 2;\n");
    r.commit("change\n\nCloses #12");
    const args = ["--base", "main", "--head", "agent/issue-12-change"];
    const allowed = main([...args, "--issue", "12", "--repo", REPO], gitIn(r.dir));
    expect(allowed.exitCode).toBe(0);
    expect(JSON.parse(allowed.line)).toMatchObject({ allowed: true, counted: { files: 1 } });

    r.write(".github/workflows/evil.yml", "on: push\n");
    r.commit("more");
    const refused = main(args, gitIn(r.dir));
    expect(refused.exitCode).toBe(1);
    expect(JSON.parse(refused.line)).toMatchObject({
      allowed: false,
      refusals: [{ rule: "protected-path", path: ".github/workflows/evil.yml" }],
    });
    expect(refused.words).toContain("### Developer guard: refused");
    expect(refused.words).toContain("`.github/workflows/evil.yml`");

    const unreadable = main(["--base", "main", "--head", "no-such-branch"], gitIn(r.dir));
    expect(unreadable.exitCode).toBe(2);
    expect(JSON.parse(unreadable.line)).toMatchObject({ allowed: false, couldNotRead: true });
    expect(main(["--base", "main"], gitIn(r.dir)).exitCode).toBe(2);
  });

  it("refuses a commit made under a person's name", () => {
    const r = started();
    r.write("src/a.ts", "export const a = 2;\n");
    r.commit("change", PERSON);
    const verdict = main(["--base", "main", "--head", "HEAD"], gitIn(r.dir));
    expect(verdict.exitCode).toBe(1);
    expect(rules(verdict.verdict ?? { refusals: [] })).toEqual(["commit-author"]);
  });
});

describe("shown and refusalLines", () => {
  it("keeps untrusted text on one line, without control characters or code-span ends", () => {
    expect(shown("a\nb\u0000c`d\u007f")).toBe("a?b?c'd?");
    expect(shown("x".repeat(500))).toHaveLength(161);
    expect(shown("::error::x\n::add-mask::y")).not.toContain("\n");
  });

  it("lists at most the number asked for, and says how many more there are", () => {
    const verdict = judge(
      change(Array.from({ length: 5 }, (_, index) => file(`.github/f${index}.yml`))),
    );
    const lines = refusalLines(verdict, 3);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/^- `\.github\/f0\.yml`: only the maintainer changes it/);
    expect(lines[3]).toBe("- and 2 more of the same kinds");
  });
});
