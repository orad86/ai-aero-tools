// Builds the OpenAI-format `tools` array and the name → handler map from domain lists.
// Used by the public registry (src/tools/index.ts) and by deployments that add their own domains.

import { toolLogger } from "../utils/logger";

export type ToolHandler = (args: any) => Promise<any>;

export interface ToolModule {
  definition: {
    function: {
      name: string;
      description?: string;
      parameters?: Record<string, unknown>;
    };
  };
  execute?: ToolHandler;
  /** Set by defineTool. */
  meta?: { requiresEnv?: readonly string[] };
}

export type ToolDomain =
  | "weather"
  | "navigation"
  | "airspace"
  | "aircraft"
  | "flight_planning"
  | "operations"
  | "intelligence"
  | "utilities"
  | "visualization";

export interface ToolRegistration {
  tool: ToolModule;
  aliases?: string[];
  handler?: ToolHandler;
  /** Environment variables the tool cannot work without. Tools that only degrade without a key list nothing. */
  requiresEnv?: string[];
}

export interface ToolDomainConfig {
  id: ToolDomain;
  label: string;
  description: string;
  tools: ToolRegistration[];
}

export interface ToolRegistry {
  /** Tool definitions in OpenAI function-calling format. */
  tools: ToolModule["definition"][];
  /** Tool name (and alias) → handler, with structured logging. */
  handlers: Record<string, ToolHandler>;
  toolDomains: ToolDomainConfig[];
}

export interface CreateToolsOptions {
  /** Keep only these domains. Default: all. */
  domains?: ToolDomain[];
  /** Tool names to leave out. */
  exclude?: string[];
  /** Leave out tools whose required environment variables are not set. */
  hideUnconfigured?: boolean;
  /** Environment to check for hideUnconfigured. Default: process.env. */
  env?: Record<string, string | undefined>;
}

export function toolName(tool: ToolModule): string {
  const name = tool.definition?.function?.name;
  if (!name) throw new Error("All tools must expose definition.function.name to register.");
  return name;
}

/** Environment variables a registered tool needs: from the registration and from defineTool metadata. */
export function requiredEnv(registration: ToolRegistration): string[] {
  return [
    ...new Set([
      ...(registration.requiresEnv ?? []),
      ...(registration.tool.meta?.requiresEnv ?? []),
    ]),
  ];
}

/** The domains and tools that pass the filters in `options`. */
export function filterToolDomains(
  domains: ToolDomainConfig[],
  options: CreateToolsOptions = {},
): ToolDomainConfig[] {
  const env = options.env ?? process.env;
  const excluded = new Set(options.exclude ?? []);
  const isConfigured = (registration: ToolRegistration): boolean =>
    !options.hideUnconfigured ||
    requiredEnv(registration).every((entry) => entry.split("|").some((name) => Boolean(env[name])));
  return domains
    .filter((domain) => !options.domains || options.domains.includes(domain.id))
    .map((domain) => ({
      ...domain,
      tools: domain.tools.filter((r) => !excluded.has(toolName(r.tool)) && isConfigured(r)),
    }))
    .filter((domain) => domain.tools.length > 0);
}

/** Build the tools array and handler map for `domains`. Throws on a duplicate tool name. */
export function createToolRegistry(domains: ToolDomainConfig[]): ToolRegistry {
  const entries = domains.flatMap((domain) =>
    domain.tools.map((registration) => ({
      ...registration,
      domain: domain.id,
      name: toolName(registration.tool),
    })),
  );
  const handlers: Record<string, ToolHandler> = {};
  for (const entry of entries) {
    const execute = entry.handler ?? entry.tool.execute;
    if (!execute) throw new Error(`Tool "${entry.name}" does not expose an execute handler.`);
    const handler = instrumentHandler(entry.name, entry.domain, execute);
    for (const name of [entry.name, ...(entry.aliases ?? [])]) {
      if (handlers[name]) throw new Error(`Duplicate tool name "${name}".`);
      handlers[name] = handler;
    }
  }
  return { tools: entries.map((entry) => entry.tool.definition), handlers, toolDomains: domains };
}

/** Wrap a tool handler with structured logging and execution metrics. */
function instrumentHandler(name: string, domain: string, handler: ToolHandler): ToolHandler {
  return async (params: any) => {
    const startTime = Date.now();
    const log = toolLogger(name, domain);
    log.info("tool.execute.start", { params: summarizeParams(params) });
    try {
      const result = await handler(params);
      log.info("tool.execute.complete", {
        durationMs: Date.now() - startTime,
        success: result?.success !== false,
      });
      return result;
    } catch (error) {
      log.error("tool.execute.error", { durationMs: Date.now() - startTime }, error);
      throw error;
    }
  };
}

/** Summarize params for logging (redact large fields). */
function summarizeParams(params: any): Record<string, unknown> {
  if (!params || typeof params !== "object") return {};
  const summary: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" && value.length > 200) {
      summary[key] = `[string, ${value.length} chars]`;
    } else if (key === "base64Content" || key === "fileContent") {
      summary[key] = `[redacted, ${typeof value === "string" ? value.length : 0} chars]`;
    } else {
      summary[key] = value;
    }
  }
  return summary;
}
