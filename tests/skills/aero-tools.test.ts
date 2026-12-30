// The published agent skill names tools by hand: its catalog must hold exactly the public tools,
// under their own domains, and its text must not name a tool that does not exist.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { toolDomains } from "../../src/tools";

const SKILL_DIR = join(__dirname, "../../skills/aero-tools");
const FILES = ["SKILL.md", "references/setup.md", "references/tool-catalog.md"];
/** Agent clients refuse a skill whose description is longer. */
const MAX_DESCRIPTION_CHARS = 1024;

const read = (file: string) => readFileSync(join(SKILL_DIR, file), "utf8");
const toolNames = toolDomains.flatMap((domain) =>
  domain.tools.map(({ tool }) => tool.definition.function.name),
);

function catalogByDomain(): Record<string, string[]> {
  const sections = read("references/tool-catalog.md").split(/^## /m).slice(1);
  return Object.fromEntries(
    sections.map((section) => [
      section.split("\n")[0].trim(),
      [...section.matchAll(/^- `([a-z0-9_]+)`:/gm)].map((match) => match[1]).sort(),
    ]),
  );
}

describe("aero-tools skill", () => {
  it("lists every public tool once, under its domain", () => {
    const expected = Object.fromEntries(
      toolDomains.map((domain) => [
        domain.label,
        domain.tools.map(({ tool }) => tool.definition.function.name).sort(),
      ]),
    );
    expect(catalogByDomain()).toEqual(expected);
  });

  it("names only tools that exist", () => {
    const verbs = [...new Set(toolNames.map((name) => name.split("_")[0]))].join("|");
    const toolLike = new RegExp(`\\b(?:${verbs})_[a-z0-9_]+\\b`, "g");
    const named = FILES.flatMap((file) => read(file).match(toolLike) ?? []);
    expect(named.length).toBeGreaterThan(toolNames.length);
    expect(named.filter((name) => !toolNames.includes(name))).toEqual([]);
  });

  it("has a name, a description short enough to load, and links that resolve", () => {
    const skill = read("SKILL.md");
    expect(skill).toMatch(/^---\nname: aero-tools\n/);
    const description = /^description: (.*)$/m.exec(skill)?.[1] ?? "";
    expect(description).not.toBe("");
    expect(description.length).toBeLessThanOrEqual(MAX_DESCRIPTION_CHARS);
    // An unquoted YAML value ends the parse at ": "
    expect(description).not.toContain(": ");
    const links = [...skill.matchAll(/\]\((references\/[^)]+)\)/g)].map((match) => match[1]);
    expect(links.filter((link) => !existsSync(join(SKILL_DIR, link)))).toEqual([]);
  });
});
