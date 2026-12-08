// The MCP server for a set of tools, independent of the transport (stdio or HTTP).

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

import {
  toMcpToolResult,
  toMcpTools,
  type McpToolResult,
  type OpenAiToolDefinition,
} from "../adapters";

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

/** An MCP server that lists `tools` and dispatches calls to `handlers`. */
// The low-level Server passes our JSON Schemas through unchanged; McpServer would need zod shapes.
// eslint-disable-next-line @typescript-eslint/no-deprecated
export function createMcpServer(toolSet: McpToolSet): Server {
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {} } },
  );
  const mcpTools = toMcpTools(toolSet.tools);
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: mcpTools }));
  server.setRequestHandler(CallToolRequestSchema, (request) =>
    callTool(toolSet, request.params.name, request.params.arguments ?? {}),
  );
  return server;
}
