// The instructions an MCP client puts in the model's context when it connects. A line is sent only when
// the server offers every tool it names, so AERO_TOOLS_* filters never leave a dead reference.

import type { McpPrompt } from "./prompts";
import { toolsNamedIn } from "./recipes";

/** Claude Code cuts longer instructions off. */
export const MAX_INSTRUCTIONS_CHARS = 4096;

const INTRO = `Aviation data and calculations for flight planning. For any aviation figure (weather, NOTAMs, airports, routes, traffic, fuel, times, distances, performance), call the matching tool and never answer from memory: a remembered figure is stale or wrong, while a tool gives its source and time. If a tool fails, say so instead of filling the gap.`;

const CHAINS = [
  "- Weather at an airport: `get_metar_taf`, and `detect_weather_hazards` when it is marginal.",
  "- NOTAMs for one flight: `get_notams` with `flight` (airports, route, times, level), one airport or FIR per call. It ranks what matters and moves the rest to `dropped` with the reason.",
  "- IFR route: `find_enroute_route`, then `get_winds_aloft` along it, `generate_nav_log`, `check_flight_compliance`.",
  "- VFR route in Israel: `find_cvfr_route`.",
  "- Whole briefing: `generate_flight_briefing` with the flight, plus what you already fetched. Ask the user for each `missingData` item marked `isRequired`.",
  "- What changed since a briefing: `get_briefing_changes`. The tools store nothing: keep its `checkedAtUtc` and `notamIds` for the next call.",
  "- Whether a plan still holds: `check_plan_assumptions`, with limits the pilot confirmed.",
  "- US regulations: `search_cfr_regulations`, then `get_cfr_section` for the text.",
  "- Theory and procedures: `search_knowledge_base`; cite its `citationText`.",
];

const RULES = `Calling:
- Call tools in parallel when neither needs the other's result, and pass one tool's output to the next instead of fetching it again.
- Airports are ICAO codes in capitals; times are UTC. Convert the user's local time and say so.
- Never invent a load, fuel figure, limit or time: ask. An invalid call returns every problem and a valid example: correct it and retry once.

Reporting:
- Lead with what matters for the flight, then the raw report. Give the source and the time of the data.
- Pass on \`notes\`, \`warnings\` and what was not checked. \`unknown\`, \`null\` and an empty list from a source that failed or doesn't cover the airport mean "not checked", never "nothing there".
- Navigation data is a frozen snapshot: report the staleness note with any route.
- Save \`formattedHtml\`, \`html\` and \`svg\` to a file; don't paste them.
- Give findings, not a go / no-go verdict: that is the pilot's decision. For a real flight, add that official sources must be checked.`;

const SKILL_URL = "https://github.com/orad86/ai-aero-tools/tree/main/skills/aero-tools";

const SKILL_LINE = `The full guide is the aero-tools skill, which this server delivers: load it before a request that takes several tools. If your client doesn't list it, the user can install it: ${SKILL_URL}`;

function promptLines(prompts: readonly McpPrompt[]): string {
  const list = prompts.map(({ name, summary }) => `- ${name}: ${summary}`).join("\n");
  return `Step-by-step recipes, which the user starts as prompts (slash commands) of this server. When a request fits one, mention it:\n${list}`;
}

/** The instructions for a server that offers `toolNames` and `prompts`. */
export function serverInstructions(
  toolNames: ReadonlySet<string>,
  prompts: readonly McpPrompt[],
): string {
  const chains = CHAINS.filter((line) => toolsNamedIn(line).every((name) => toolNames.has(name)));
  return [
    INTRO,
    ...(chains.length > 0 ? [`Which tool:\n${chains.join("\n")}`] : []),
    RULES,
    ...(prompts.length > 0 ? [promptLines(prompts), SKILL_LINE] : []),
  ].join("\n\n");
}
