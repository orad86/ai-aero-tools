// The MCP server for a set of tools, independent of the transport (stdio or HTTP).

import { join } from "node:path";

import {
  McpServer,
  ProtocolError,
  ProtocolErrorCode,
  type CallToolResult,
  type GetPromptResult,
  type ListToolsResult,
  type ServerExtension,
} from "@modelcontextprotocol/server";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";

import {
  toMcpToolResult,
  toMcpTools,
  type McpToolResult,
  type OpenAiToolDefinition,
} from "../adapters";
import { serverInstructions } from "./instructions";
import { promptsFor, promptText, toMcpPrompt, type McpPrompt } from "./prompts";
import { logger } from "../utils/logger";

export interface McpToolSet {
  tools: readonly OpenAiToolDefinition[];
  handlers: Readonly<Record<string, (args: Record<string, unknown>) => Promise<unknown>>>;
}

export const SERVER_NAME = "ai-aero-tools";

// eslint-disable-next-line @typescript-eslint/no-require-imports
export const SERVER_VERSION = (require("../../package.json") as { version: string }).version;

function errorResult(text: string): McpToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

async function callTool(
  toolSet: McpToolSet,
  name: string,
  args: Record<string, unknown>,
): Promise<McpToolResult> {
  const handler = toolSet.handlers[name];
  if (!handler) return errorResult(`Unknown tool: ${name}`);
  try {
    return toMcpToolResult((await handler(args)) as Parameters<typeof toMcpToolResult>[0]);
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : String(error));
  }
}

function getPrompt(
  prompts: readonly McpPrompt[],
  toolNames: ReadonlySet<string>,
  request: { name: string; arguments?: Record<string, string> },
): GetPromptResult {
  const prompt = prompts.find(({ name }) => name === request.name);
  if (!prompt) {
    const names = prompts.map(({ name }) => name).join(", ") || "none";
    throw new ProtocolError(
      ProtocolErrorCode.InvalidParams,
      `Unknown prompt: ${request.name}. Available: ${names}.`,
    );
  }
  const text = promptText(prompt, (request.arguments?.flight ?? "").trim(), toolNames);
  return {
    description: toMcpPrompt(prompt).description,
    messages: [{ role: "user", content: { type: "text", text } }],
  };
}

/** The folder of skills shipped with the package. */
const SKILLS_DIR = join(__dirname, "../../skills");

/**
 * An MCP server that lists `tools`, dispatches calls to `handlers`, offers the recipes as prompts
 * and serves `extensions`.
 */
export function createMcpServer(
  toolSet: McpToolSet,
  extensions: readonly ServerExtension[] = [],
): McpServer {
  const toolNames = new Set(toolSet.tools.map((tool) => tool.function.name));
  const prompts = promptsFor(toolNames);
  const mcpServer = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      capabilities: {
        tools: { listChanged: false },
        prompts: { listChanged: false },
        ...(extensions.length > 0 && { resources: { listChanged: false } }),
      },
      instructions: serverInstructions(toolNames, prompts),
      extensions,
    },
  );
  // Handlers set on the underlying server pass our JSON Schemas through unchanged and leave
  // argument checks to the tools, whose errors name every problem and show an example.
  const { server } = mcpServer;
  const mcpTools = toMcpTools(toolSet.tools);
  server.setRequestHandler("tools/list", (): ListToolsResult => ({ tools: mcpTools }));
  server.setRequestHandler("tools/call", (request): Promise<CallToolResult> =>
    callTool(toolSet, request.params.name, request.params.arguments ?? {}),
  );
  server.setRequestHandler("prompts/list", () => ({ prompts: prompts.map(toMcpPrompt) }));
  server.setRequestHandler("prompts/get", (request) =>
    getPrompt(prompts, toolNames, request.params),
  );
  return mcpServer;
}

/**
 * Loads the skill once and returns a function that builds a server serving it.
 * A tool set that can't run any of the skill's recipes gets no skill.
 */
export async function mcpServerFactory(toolSet: McpToolSet): Promise<() => McpServer> {
  const toolNames = new Set(toolSet.tools.map((tool) => tool.function.name));
  if (promptsFor(toolNames).length === 0) return () => createMcpServer(toolSet);
  const skills = await loadSkills(SKILLS_DIR, {
    onWarning: ({ path, message }) => {
      logger.warn("mcp.skill.warning", { module: "mcp-server", path, message });
    },
  });
  return () => createMcpServer(toolSet, [skills]);
}
