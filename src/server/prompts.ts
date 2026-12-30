// The MCP prompts: the skill's recipes as commands the user starts. A prompt is offered only when the
// server has the tools it can't do without; other missing tools are named in its text.

import { tools } from "../tools";
import { skillRecipes, toolsNamedIn } from "./recipes";

export interface McpPrompt {
  name: string;
  title: string;
  /** One line for the client's menu and the server instructions. */
  summary: string;
  /** Recipe names in SKILL.md. With more than one, the model picks the one that fits. */
  recipes: readonly string[];
  /** Tools without which the recipe makes no sense. */
  requiredTools: readonly string[];
}

export const PROMPTS: readonly McpPrompt[] = [
  {
    name: "plan-flight",
    title: "Plan a flight",
    summary: "route, winds, fuel, NOTAMs and documents for a VFR or IFR flight",
    recipes: ["Local VFR trip", "IFR cross-country / airline-style plan"],
    requiredTools: ["get_metar_taf", "generate_nav_log"],
  },
  {
    name: "quick-weather",
    title: "Quick weather check",
    summary: "flight category, wind, trend and hazards at one or more airports",
    recipes: ["Quick weather check (one or more airports)"],
    requiredTools: ["get_metar_taf"],
  },
  {
    name: "brief-assumptions",
    title: "Brief the assumptions",
    summary: "what has to stay true for the plan to work, and whether it does now",
    recipes: ["Brief the assumptions"],
    requiredTools: ["check_plan_assumptions"],
  },
  {
    name: "watch-flight",
    title: "Watch a flight",
    summary: "check again until departure and speak up only when something changes",
    recipes: ["Watch a flight"],
    requiredTools: ["get_briefing_changes", "check_plan_assumptions"],
  },
  {
    name: "cross-check-ofp",
    title: "Cross-check an OFP",
    summary: "compare an operational flight plan with current weather, NOTAMs and its own sums",
    recipes: ["OFP cross-check"],
    requiredTools: ["get_metar_taf", "check_flight_compliance"],
  },
  {
    name: "challenge-plan",
    title: "Challenge the plan",
    summary: "an interview that questions every weak point of the plan, in rounds",
    recipes: ["Challenge the plan"],
    requiredTools: ["get_metar_taf", "check_plan_assumptions"],
  },
];

const PUBLIC_TOOL_NAMES = new Set(tools.map((tool) => tool.function.name));

const FLIGHT_ARGUMENT = {
  name: "flight",
  description:
    'The flight in your own words, e.g. "LLBG to LCLK tomorrow 0800Z, C172, VFR". Optional: without it you are asked.',
  required: false,
};

export const promptsFor = (toolNames: ReadonlySet<string>): McpPrompt[] =>
  PROMPTS.filter(({ requiredTools }) => requiredTools.every((name) => toolNames.has(name)));

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A prompt as `prompts/list` returns it. */
export const toMcpPrompt = ({ name, title, summary }: McpPrompt) => ({
  name,
  title,
  description: `${capitalized(summary)}.`,
  arguments: [FLIGHT_ARGUMENT],
});

function recipeTexts(prompt: McpPrompt) {
  const recipes = skillRecipes().filter(({ name }) => prompt.recipes.includes(name));
  return { intro: recipes[0]?.sectionIntro ?? "", text: recipes.map((r) => r.text).join("\n\n") };
}

/** Claude Code splits what follows a command on spaces and sends one word per argument. */
const flightLine = (flight: string) =>
  flight
    ? `Flight: ${flight}\nSome clients pass on only the first word: if the user's command shows more, go by all of it.`
    : "No flight is given: take it from this conversation, or ask for it first.";

/** The message a prompt puts in the conversation, on a server that offers `toolNames`. */
export function promptText(
  prompt: McpPrompt,
  flight: string,
  toolNames: ReadonlySet<string>,
): string {
  const { intro, text } = recipeTexts(prompt);
  const missing = toolsNamedIn(text).filter(
    (name) => PUBLIC_TOOL_NAMES.has(name) && !toolNames.has(name),
  );
  return [
    `${prompt.title}, with this server's aviation tools.`,
    flightLine(flight),
    prompt.recipes.length > 1 ? "Follow the recipe that fits the flight." : "Follow this recipe.",
    intro,
    text,
    ...(missing.length > 0
      ? [
          `This server doesn't offer ${missing.join(", ")}: skip those calls and say what that leaves unchecked.`,
        ]
      : []),
  ].join("\n\n");
}
