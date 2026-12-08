// Tool filters for the MCP server, read from environment variables:
//   AERO_TOOLS_DOMAINS=weather,navigation     keep only these domains
//   AERO_TOOLS_EXCLUDE=get_winds_aloft         leave out these tools
//   AERO_TOOLS_HIDE_UNCONFIGURED=1             leave out tools whose API key is not set

import type { CreateToolsOptions, ToolDomain } from "./tools/registry";

const DOMAINS: ToolDomain[] = [
  "weather",
  "navigation",
  "airspace",
  "aircraft",
  "flight_planning",
  "operations",
  "intelligence",
  "utilities",
  "visualization",
];

const list = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

/** CreateToolsOptions from AERO_TOOLS_* variables. Throws on an unknown domain name. */
export function toolOptionsFromEnv(
  env: Record<string, string | undefined> = process.env,
): CreateToolsOptions {
  const domains = list(env.AERO_TOOLS_DOMAINS);
  const unknown = domains.filter((domain) => !DOMAINS.includes(domain as ToolDomain));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown AERO_TOOLS_DOMAINS value: ${unknown.join(", ")}. Use any of: ${DOMAINS.join(", ")}.`,
    );
  }
  const hide = (env.AERO_TOOLS_HIDE_UNCONFIGURED ?? "").toLowerCase();
  return {
    ...(domains.length > 0 && { domains: domains as ToolDomain[] }),
    ...(list(env.AERO_TOOLS_EXCLUDE).length > 0 && { exclude: list(env.AERO_TOOLS_EXCLUDE) }),
    hideUnconfigured: hide === "1" || hide === "true",
    env,
  };
}
