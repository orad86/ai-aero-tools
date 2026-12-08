// Model Context Protocol format: tools take `inputSchema`, results are text content.

import { inputSchemaOf, type OpenAiToolDefinition, type ToolEnvelope } from "./types";

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown> & { type: "object" };
}

export interface McpToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

/** Converts the `tools` export (OpenAI format) for an MCP `tools/list` response. */
export function toMcpTools(tools: readonly OpenAiToolDefinition[]): McpTool[] {
  return tools.map((definition) => ({
    name: definition.function.name,
    description: definition.function.description ?? "",
    inputSchema: inputSchemaOf(definition),
  }));
}

/** Converts a tool result for an MCP `tools/call` response. */
export function toMcpToolResult(result: ToolEnvelope): McpToolResult {
  const failed = result.success === false || Boolean(result.error);
  return failed
    ? { content: [{ type: "text", text: result.error ?? "Unknown error" }], isError: true }
    : { content: [{ type: "text", text: JSON.stringify(result.data ?? result, null, 2) }] };
}
