// The recipes of the published agent skill (skills/aero-tools/SKILL.md), read from the file so the skill
// and the server's prompts can't drift apart. The folder ships in the npm package and the Docker image.

import { readFileSync } from "node:fs";
import { join } from "node:path";

const SKILL_FILE = join(__dirname, "../../skills/aero-tools/SKILL.md");

export interface Recipe {
  name: string;
  /** What its section says about every recipe in it. */
  sectionIntro: string;
  /** The recipe as the skill writes it, starting with its bold name. */
  text: string;
}

const RECIPE_NAME = /^\*\*([^*]+):\*\*/;

/** The recipes under one "### Recipes…" heading: the text before the first bold name is its intro. */
function recipesInSection(section: string): Recipe[] {
  const [head = "", ...parts] = section.split(/^(?=\*\*[^*]+:\*\*)/m);
  const sectionIntro = head.slice(head.indexOf("\n") + 1).trim();
  return parts.map((part) => ({
    name: RECIPE_NAME.exec(part)?.[1] ?? "",
    sectionIntro,
    text: part.trim(),
  }));
}

export function parseRecipes(skill: string): Recipe[] {
  return skill
    .split(/^(?=#{2,3} )/m)
    .filter((section) => section.startsWith("### Recipes"))
    .flatMap(recipesInSection);
}

/** The snake_case words in backticks: tool names, and here and there a field value such as `at_risk`. */
export const toolsNamedIn = (text: string): string[] => [
  ...new Set([...text.matchAll(/`([a-z0-9]+(?:_[a-z0-9]+)+)`/g)].map((match) => match[1] ?? "")),
];

let cached: readonly Recipe[] | undefined;

export function skillRecipes(): readonly Recipe[] {
  cached ??= parseRecipes(readFileSync(SKILL_FILE, "utf8"));
  return cached;
}
