// What .github/workflows/developer.yml must keep saying. The repository has no YAML parser among
// its dependencies, so these tests read the file as text: a job is the lines from its key to the
// next key at the same depth. They check the words of the file, not what GitHub does with them.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DEFAULTS } from "../../scripts/developer-gate";
import { AGENT_EMAILS, LIMITS } from "../../scripts/developer-guard";
import { DEFAULT_MODEL, MODELS } from "../../scripts/developer-task";

const ROOT = join(__dirname, "../..");
const WORKFLOWS = join(ROOT, ".github/workflows");
const TEXT = readFileSync(join(WORKFLOWS, "developer.yml"), "utf8");
const PACKAGE = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  scripts: Record<string, string>;
};

/** The text of one job: from "  <id>:" to the next line indented by two spaces and a letter. */
function job(id: string, text = TEXT): string {
  const lines = text.split("\n");
  const start = lines.indexOf(`  ${id}:`);
  if (start < 0) throw new Error(`No job ${id}`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^ {2}[A-Za-z#]/.test(line));
  return [lines[start], ...(end < 0 ? rest : rest.slice(0, end))].join("\n");
}
/** The folded `if:` of a job, on one line. */
function condition(text: string): string {
  const match = /\n {4}if: (?:>-\n((?: {6}.*\n)+)|(.*)\n)/.exec(text);
  if (!match) throw new Error("The job has no if");
  return (match[1] ?? match[2] ?? "").replace(/\s+/g, " ").trim();
}
/** The job's `permissions:` block as written, without comments. */
function permissions(text: string): Record<string, string> {
  const match = /\n {4}permissions:\n((?: {6}.*\n)+)/.exec(text);
  if (!match) throw new Error("The job has no permissions");
  return Object.fromEntries(
    (match[1] ?? "")
      .split("\n")
      .map((line) => line.replace(/#.*$/, "").trim())
      .filter((line) => line !== "")
      .map((line) => line.split(":").map((part) => part.trim()) as [string, string]),
  );
}
/** The value of `--flag "a,b,c"` in a job's claude_args, as a list. */
function listed(text: string, flag: string): string[] {
  const match = new RegExp(`--${flag} "([^"]*)"`).exec(text);
  if (!match) throw new Error(`No --${flag}`);
  return (match[1] ?? "").split(",");
}

const GATE = job("gate");
const CLAIM = job("claim");
const BUILD = job("build");
const PUBLISH = job("publish");
const ONLY_A_REAL_RUN =
  "${{ contains(fromJSON('[\"workflow_dispatch\", \"issues\", \"schedule\"]'), github.event_name) && github.ref == 'refs/heads/main' && needs.gate.outputs.run == 'true' }}";
const OWNERS_LABEL =
  "(github.event.label.name == 'agent-ready' && github.event.sender.login == github.repository_owner)";

describe("when the workflow runs", () => {
  it("starts by hand, on a label, every six hours, or on a pull request", () => {
    const on = TEXT.slice(TEXT.indexOf("\non:\n"), TEXT.indexOf("\npermissions:"));
    const triggers = [...on.matchAll(/^ {2}([a-z_]+):/gm)].map((match) => match[1]);
    expect(triggers).toEqual(["workflow_dispatch", "issues", "schedule", "pull_request"]);
    // Only "labeled": an issue that is opened, edited or commented on starts nothing.
    expect(on).toContain("  issues:\n    types: [labeled]\n");
    expect(on.match(/cron: .*/g)).toEqual(['cron: "17 */6 * * *"']);
  });

  it("lets a label start the gate only when it is agent-ready and the owner applied it", () => {
    expect(condition(GATE)).toBe(`\${{ github.event_name != 'issues' || ${OWNERS_LABEL} }}`);
    expect(DEFAULTS.readyLabel).toBe("agent-ready");
  });

  it("uses no pull_request_target, and workflow_run only where it was reviewed", () => {
    const files = readdirSync(WORKFLOWS).filter((name) => /\.ya?ml$/.test(name));
    expect(files.length).toBeGreaterThan(5);
    const using = (trigger: string) =>
      files.filter((name) =>
        new RegExp(`^\\s*${trigger}:`, "m").test(readFileSync(join(WORKFLOWS, name), "utf8")),
      );
    expect(using("pull_request_target")).toEqual([]);
    // release-prepare.yml runs main's code after a release, and reads no artifact and no pull request.
    expect(using("workflow_run")).toEqual(["release-prepare.yml"]);
  });

  it("gives the workflow no permission of its own: each job asks", () => {
    expect(TEXT).toMatch(/^permissions: \{\}$/m);
    for (const id of ["gate", "claim", "build", "publish", "rehearse-pack", "rehearse-guard"]) {
      expect(Object.keys(permissions(job(id))).length, id).toBeGreaterThan(0);
    }
  });

  it("never runs two builds at once, never cancels one under way, and keeps other labels out of the queue", () => {
    const block = TEXT.slice(TEXT.indexOf("\nconcurrency:\n"), TEXT.indexOf("\ndefaults:"));
    expect(block.replace(/\s+/g, " ").trim()).toBe(
      "concurrency: group: >- developer-${{ github.event_name == 'pull_request' && github.ref " +
        `|| (github.event_name == 'issues' && !${OWNERS_LABEL} && github.run_id) ` +
        "|| 'build' }} cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
    );
  });

  it("keeps the gate's job name, which other workflows' rules may name", () => {
    expect(GATE).toContain("    name: Developer gate\n");
  });
});

describe("the jobs that act", () => {
  it("run only on a start by hand, by label or by the clock, from main, when the gate said run", () => {
    expect(condition(CLAIM)).toBe(ONLY_A_REAL_RUN);
    expect(condition(BUILD)).toBe(ONLY_A_REAL_RUN);
    expect(condition(PUBLISH)).toBe(ONLY_A_REAL_RUN.replace("${{ ", "${{ always() && "));
    expect(CLAIM).toContain("    needs: gate\n");
    expect(BUILD).toContain("    needs: [gate, claim]\n");
    expect(PUBLISH).toContain("    needs: [gate, claim, build]\n");
  });

  it("are the only jobs that hold a secret or may write", () => {
    for (const id of ["gate", "rehearse-pack", "rehearse-guard"]) {
      const text = job(id);
      expect(text, id).not.toContain("secrets.");
      expect(text, id).not.toContain("claude-code-action");
      expect(Object.values(permissions(text)), id).not.toContain("write");
      expect(condition(text), id).not.toContain("workflow_dispatch");
    }
    expect(condition(job("rehearse-pack"))).toBe("${{ github.event_name == 'pull_request' }}");
    expect(condition(job("rehearse-guard"))).toBe("${{ github.event_name == 'pull_request' }}");
  });

  it("have a time limit, each", () => {
    expect(GATE).toContain("timeout-minutes: 10");
    expect(CLAIM).toContain("timeout-minutes: 5");
    expect(BUILD).toContain("    timeout-minutes: 60\n");
    expect(BUILD).toContain("        timeout-minutes: 45 #");
    expect(PUBLISH).toContain("    timeout-minutes: 20\n");
  });
});

describe("the build job, where the model runs", () => {
  it("can only read", () => {
    expect(permissions(BUILD)).toEqual({
      contents: "read",
      issues: "read",
      "pull-requests": "read",
    });
    expect(BUILD).not.toContain("id-token");
  });

  it("gives the action this job's own token, so no app token exists in it", () => {
    expect(BUILD).toContain("github_token: ${{ github.token }}");
    expect(BUILD).not.toContain("additional_permissions");
  });

  it("holds one secret, the subscription token, and no key of a model provider", () => {
    const secrets = [...BUILD.matchAll(/secrets\.([A-Z_]+)/g)].map((match) => match[1]);
    expect(secrets).toEqual(["CLAUDE_CODE_OAUTH_TOKEN"]);
    expect(TEXT).not.toMatch(/ANTHROPIC_API_KEY|OPENAI_API_KEY|anthropic_api_key/);
    expect(BUILD).toContain('CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1"');
  });

  it("sets up the sandbox of the model's commands before the model, and fails without it", () => {
    const setup = BUILD.indexOf("- name: Set up the sandbox the model's commands run in\n");
    const model = BUILD.indexOf("uses: anthropics/claude-code-action");
    expect(setup).toBeGreaterThan(0);
    expect(model).toBeGreaterThan(setup);
    const step = BUILD.slice(setup, BUILD.indexOf("- name: Build the issue\n"));
    expect(step).toContain("apt-get install -y --no-install-recommends bubblewrap socat");
    expect(step).toContain("command -v bwrap\n");
    expect(step).toContain("command -v socat\n");
    // It ends by starting bubblewrap in namespaces of its own, and fails the job when it cannot.
    expect(step).toMatch(
      /if ! bwrap --unshare-user --unshare-pid --unshare-net [^\n]+ true; then\n +echo "::error::[^\n]+\n +exit 1\n +fi\n/,
    );
    expect(step).not.toContain("continue-on-error");
    // The pack step is told, so that the report says the model was never started.
    expect(BUILD).toContain("        id: sandbox\n");
    expect(BUILD).toContain("SANDBOX_OUTCOME: ${{ steps.sandbox.outcome }}");
  });

  it("changes no kernel or AppArmor setting, and switches off neither scrub nor sandbox", () => {
    expect(TEXT).not.toMatch(/sysctl|apparmor_parser|\/etc\/apparmor|\/proc\/sys/);
    expect(TEXT).not.toMatch(/CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "?0/);
    expect(TEXT).not.toMatch(/dangerouslyDisableSandbox|--settings|excludedCommands/);
    // The job sets the scrub once, for all its steps: no step has a value of its own.
    expect(BUILD.match(/CLAUDE_CODE_SUBPROCESS_ENV_SCRUB/g)).toHaveLength(1);
  });

  it("writes no cache and keeps no checkout credential", () => {
    expect(BUILD).toContain("persist-credentials: false");
    expect(BUILD).toContain("package-manager-cache: false");
    expect(BUILD).not.toMatch(/cache: npm/);
    expect(BUILD).toContain("npm ci --ignore-scripts");
  });

  it("takes the model and the prompt from the task step, and limits the turns", () => {
    expect(BUILD).toContain("--model ${{ steps.task.outputs.model }}");
    expect(BUILD).toContain("prompt: ${{ steps.task.outputs.prompt }}");
    expect(BUILD).toContain("--max-turns 200\n");
    expect(BUILD).toContain("AGENT_MODEL: ${{ vars.AGENT_MODEL }} # unset means " + DEFAULT_MODEL);
    expect(MODELS).toContain(DEFAULT_MODEL);
    // The issue's text reaches the model through the task script only, never through an expression.
    expect(TEXT).not.toMatch(/github\.event\.(issue|comment|pull_request\.(title|body|head\.ref))/);
  });

  it("commits as the account the guard accepts", () => {
    const email = /git config user\.email "([^"]+)"/.exec(BUILD)?.[1];
    expect(AGENT_EMAILS).toContain(email);
  });

  it("runs in a permission mode that asks, with nobody to answer", () => {
    expect(BUILD).toContain("--permission-mode acceptEdits\n");
    expect(TEXT).not.toMatch(/bypassPermissions|dangerously-skip-permissions|permission-mode auto/);
  });

  it("lets the model edit files inside the checkout by a rule, and nowhere else", () => {
    // With the scrub on the session starts in the mode "default", where an edit needs a rule.
    const edits = listed(BUILD, "allowedTools").filter((rule) =>
      /^(Edit|Write|NotebookEdit)/.test(rule),
    );
    expect(edits).toEqual(["Edit(/**)"]);
    for (const rule of [
      "Edit(/.github/**)",
      "Edit(/AGENTS.md)",
      "Edit(/CLAUDE.md)",
      "Edit(/ROADMAP.md)",
    ]) {
      expect(listed(BUILD, "disallowedTools")).toContain(rule);
    }
    expect(BUILD).not.toContain("--add-dir");
  });

  const allowed = listed(BUILD, "allowedTools");
  const denied = listed(BUILD, "disallowedTools");

  it("allows exactly this list of tools", () => {
    expect(allowed).toEqual([
      "Read",
      "Grep",
      "Glob",
      "Edit(/**)",
      "Bash(git status:*)",
      "Bash(git diff:*)",
      "Bash(git log:*)",
      "Bash(git show:*)",
      "Bash(git add:*)",
      "Bash(git rm:*)",
      "Bash(git mv:*)",
      "Bash(git restore:*)",
      "Bash(git commit:*)",
      "Bash(npm run format)",
      "Bash(npm run format:check)",
      "Bash(npm run lint)",
      "Bash(npx tsc --noEmit)",
      "Bash(npm run typecheck:strict)",
      "Bash(npm test)",
      "Bash(npm test --:*)",
      "Bash(npx vitest run:*)",
      "Bash(npm run docs:tools)",
      "Bash(npm run docs:tools -- --check)",
      "Bash(npm run examples)",
      "Bash(npm run bench:check -- --offline)",
      "Bash(npx tsx:*)",
    ]);
  });

  it("allows no web tool, no gh, no push, no fetch, no install and no open shell", () => {
    for (const rule of allowed) {
      expect(rule, rule).not.toMatch(/^(Bash|Bash\(\*\)|WebFetch|WebSearch|Task|Agent)$/);
      expect(rule, rule).not.toMatch(
        /\b(gh|curl|wget|push|fetch|pull|clone|remote|config|checkout|switch|reset|npm (ci|install|i|exec|publish)|npx --yes|sh|bash|node)\b/,
      );
      expect(rule, rule).not.toMatch(/^mcp__/);
    }
    for (const rule of [
      "WebFetch",
      "WebSearch",
      "Bash(gh:*)",
      "Bash(curl:*)",
      "Bash(git push:*)",
    ]) {
      expect(denied).toContain(rule);
    }
  });

  it("allows every command of the CI set in AGENTS.md as written there, and no paid run", () => {
    const agents = readFileSync(join(ROOT, "AGENTS.md"), "utf8");
    const set = /Run the CI set before calling a change done: ([^.]+)\./.exec(agents)?.[1] ?? "";
    const names = [...set.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? "");
    expect(names).toHaveLength(8);
    for (const name of names) {
      const command =
        name === "tsc --noEmit"
          ? "npx tsc --noEmit"
          : `npm ${name === "test" ? "" : "run "}${name}`;
      expect(allowed, command).toContain(`Bash(${command})`);
    }
  });

  it("names the two paid benchmark runs as they are in package.json, and denies both", () => {
    // If these scripts move, the deny rules below must follow.
    expect(PACKAGE.scripts.bench).toBe("tsx bench/run.ts");
    expect(PACKAGE.scripts["bench:briefing"]).toBe("tsx bench/briefing/run.ts");
    for (const rule of [
      "Bash(npm run bench)",
      "Bash(npm run bench --:*)",
      "Bash(npm run bench:briefing)",
      "Bash(npm run bench:briefing --:*)",
      "Bash(npx tsx bench/run.ts:*)",
      "Bash(npx tsx bench/briefing/run.ts:*)",
    ]) {
      expect(denied, rule).toContain(rule);
    }
    // No allowed rule is one of the paid commands, or a prefix that covers "npm run bench".
    const paid = [
      "npm run bench",
      "npm run bench -- --max-cost 5",
      "npm run bench:briefing -- --max-cost 5",
    ];
    for (const rule of allowed) {
      const inner = /^Bash\((.*)\)$/.exec(rule)?.[1];
      if (inner === undefined) continue;
      for (const command of paid) {
        const covers = inner.endsWith(":*")
          ? command.startsWith(inner.slice(0, -2))
          : command === inner;
        expect(covers, `${rule} covers ${command}`).toBe(false);
      }
    }
    // The paid runs refuse to start without a cap, whoever calls them.
    expect(readFileSync(join(ROOT, "bench/run.ts"), "utf8")).toContain(
      'throw new Error("This run is billed. Set a cap in USD, for example: --max-cost 5")',
    );
  });

  it("hands over with the copy of the scripts made before the model started", () => {
    const copy = BUILD.indexOf('cp scripts/developer-*.ts "$RUNNER_TEMP/developer-scripts/"');
    const model = BUILD.indexOf("uses: anthropics/claude-code-action");
    const pack = BUILD.indexOf(
      'npx tsx "$RUNNER_TEMP/developer-scripts/developer-handoff.ts" pack',
    );
    expect(copy).toBeGreaterThan(0);
    expect(model).toBeGreaterThan(copy);
    expect(pack).toBeGreaterThan(model);
    expect(BUILD.slice(model)).not.toMatch(/npx tsx scripts\//);
  });
});

describe("the publish job", () => {
  it("may label and comment, and may ask for the app's token; it has no write to the code", () => {
    // pull-requests: write is what lets it label the pull request (403 without it, run 53225418891).
    expect(permissions(PUBLISH)).toEqual({
      contents: "read",
      issues: "write",
      "pull-requests": "write",
      "id-token": "write",
    });
  });

  it("checks out main, never the run's branch", () => {
    const checkout = PUBLISH.slice(
      PUBLISH.indexOf("actions/checkout"),
      PUBLISH.indexOf("actions/setup-node"),
    );
    expect(checkout).not.toMatch(/\bref:/);
    expect(PUBLISH).not.toMatch(/git (checkout|switch|merge|pull)/);
    expect(PUBLISH).toContain("--head refs/agent-run/head");
  });

  it("runs the guard before the step that can push, and that step only when the guard allowed", () => {
    const unpack = PUBLISH.indexOf("scripts/developer-handoff.ts unpack");
    const guard = PUBLISH.indexOf("npx tsx scripts/developer-guard.ts");
    const open = PUBLISH.indexOf("uses: anthropics/claude-code-action");
    expect(unpack).toBeGreaterThan(0);
    expect(guard).toBeGreaterThan(unpack);
    expect(open).toBeGreaterThan(guard);
    const step = PUBLISH.slice(
      PUBLISH.indexOf("- name: Open the pull request as the Claude app"),
      open,
    );
    expect(step).toContain("if: ${{ steps.guard.outcome == 'success' }}");
    expect(PUBLISH).toContain(
      "        id: guard\n        if: ${{ steps.plan.outcome == 'success' }}",
    );
    // Every step before it that could hold a token that writes: none does.
    expect(PUBLISH.slice(0, open)).not.toMatch(/GITHUB_TOKEN|GH_TOKEN|secrets\./);
  });

  const open = PUBLISH.slice(
    PUBLISH.indexOf("- name: Open the pull request as the Claude app"),
    PUBLISH.indexOf("- name: Report"),
  );

  it("lets the session that holds the app's token run one command and nothing else", () => {
    expect(listed(open, "allowedTools")).toEqual([
      "Bash(npx tsx scripts/developer-publish.ts open)",
    ]);
    expect(open).toContain("--permission-mode default\n");
    expect(open).toContain("--max-turns 4\n");
    expect(open).toContain("--model claude-haiku-5-5\n");
    expect(MODELS).toContain("claude-haiku-5-5");
    for (const tool of ["Read", "Grep", "Glob", "Edit", "Write", "WebFetch", "WebSearch"]) {
      expect(listed(open, "disallowedTools")).toContain(tool);
    }
  });

  it("asks for the app's token (no github_token input) and gives that session nothing a run wrote", () => {
    expect(open).not.toContain("github_token:");
    expect(open).toMatch(/additional_permissions: \|\n\s+contents: write\n/);
    // The prompt is fixed text: no expression, so no output of an earlier step or job.
    const prompt = open.slice(open.indexOf("prompt: |"), open.indexOf("claude_args:"));
    expect(prompt).toContain("npx tsx scripts/developer-publish.ts open");
    expect(prompt).not.toContain("${{");
  });

  it("reports whatever happened, and has a report that needs no script", () => {
    const report = PUBLISH.slice(PUBLISH.indexOf("- name: Report\n"));
    expect(report).toContain("if: ${{ always() }}");
    expect(report).toContain("run: npx tsx scripts/developer-publish.ts report");
    expect(report).toContain("if: ${{ always() && steps.report.outputs.reported != 'true' }}");
    expect(report).toContain('gh api --silent -X DELETE "$issue/labels/agent-working"');
    expect(readFileSync(join(ROOT, "scripts/developer-publish.ts"), "utf8")).toContain(
      'appendFileSync(process.env.GITHUB_OUTPUT, "reported=true\\n")',
    );
  });
});

describe("what the workflow and the scripts must agree on", () => {
  it("pins the action to the version the lockfile holds", () => {
    const uses = [...TEXT.matchAll(/uses: (\S+)/g)].map((match) => match[1]);
    const lock = readFileSync(join(WORKFLOWS, "actions.lock"), "utf8");
    const locked = lock.slice(
      lock.indexOf("'.github/workflows/developer.yml':"),
      lock.indexOf("'.github/workflows/release-prepare.yml':"),
    );
    expect([...new Set(uses)].sort()).toEqual(
      [...locked.matchAll(/- '([^']+)'/g)].map((match) => match[1]).sort(),
    );
    expect(uses).toContain("anthropics/claude-code-action@v1.0.298");
    for (const action of new Set(uses)) {
      expect(lock, action).toMatch(new RegExp(`\\n {4}'${action}':\\n {8}ref: `));
    }
  });

  it("puts no expression into a shell script", () => {
    // A step's "run:" is indented by eight spaces or more; the gate's output named "run" by six.
    const scripts = [
      ...TEXT.matchAll(/\n( {8,})run: (?:[|>]-?\n((?:\1 {2}.*\n|\n)+)|(.*)\n)/g),
    ].map((match) => match[2] ?? match[3] ?? "");
    expect(scripts.length).toBeGreaterThan(12);
    for (const script of scripts) expect(script).not.toContain("${{");
  });

  it("states the guard's limits as the docs do", () => {
    const docs = readFileSync(join(ROOT, "docs/agents.md"), "utf8");
    expect(docs).toContain(
      `More than ${LIMITS.maxFiles} files, or more than ${LIMITS.maxChangedLines.toLocaleString("en-US")} changed lines`,
    );
    expect(docs).toContain(`Unset means \`${DEFAULT_MODEL}\``);
  });
});
