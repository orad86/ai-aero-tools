// The MCP server for a set of tools, independent of the transport (stdio or HTTP).

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";

import {
  toMcpToolResult,
  toMcpTools,
  type McpToolResult,
  type OpenAiToolDefinition,
} from "../adapters";
import { serverInstructions } from "./instructions";
import { promptsFor, promptText, toMcpPrompt, type McpPrompt } from "./prompts";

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
) {
  const prompt = prompts.find(({ name }) => name === request.name);
  if (!prompt) {
    const names = prompts.map(({ name }) => name).join(", ") || "none";
    throw new McpError(
      ErrorCode.InvalidParams,
      `Unknown prompt: ${request.name}. Available: ${names}.`,
    );
  }
  const text = promptText(prompt, (request.arguments?.flight ?? "").trim(), toolNames);
  return {
    description: toMcpPrompt(prompt).description,
    messages: [{ role: "user" as const, content: { type: "text" as const, text } }],
  };
}

/** An MCP server that lists `tools`, dispatches calls to `handlers`, and offers the recipes as prompts. */
// The low-level Server passes our JSON Schemas through unchanged; McpServer would need zod shapes.
// eslint-disable-next-line @typescript-eslint/no-deprecated
export function createMcpServer(toolSet: McpToolSet): Server {
  const toolNames = new Set(toolSet.tools.map((tool) => tool.function.name));
  const prompts = promptsFor(toolNames);
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      capabilities: { tools: {}, prompts: {} },
      instructions: serverInstructions(toolNames, prompts),
    },
  );
  const mcpTools = toMcpTools(toolSet.tools);
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: mcpTools }));
  server.setRequestHandler(CallToolRequestSchema, (request) =>
    callTool(toolSet, request.params.name, request.params.arguments ?? {}),
  );
  server.setRequestHandler(ListPromptsRequestSchema, () => ({ prompts: prompts.map(toMcpPrompt) }));
  server.setRequestHandler(GetPromptRequestSchema, (request) =>
    getPrompt(prompts, toolNames, request.params),
  );
  return server;
}
