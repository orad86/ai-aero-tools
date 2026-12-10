// Model Context Protocol format: tools take `inputSchema`, results are text content plus any images.

import { inputSchemaOf, splitImages, type OpenAiToolDefinition, type ToolEnvelope } from "./types";

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown> & { type: "object" };
}

export interface McpToolResult {
  [key: string]: unknown;
  content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[];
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

/** Converts a tool result for an MCP `tools/call` response; `data.images` become image content. */
export function toMcpToolResult(result: ToolEnvelope): McpToolResult {
  const failed = result.success === false || Boolean(result.error);
  if (failed)
    return { content: [{ type: "text", text: result.error ?? "Unknown error" }], isError: true };
  const { data, images } = splitImages(result.data ?? result);
  return {
    content: [
      { type: "text", text: JSON.stringify(data, null, 2) },
      ...images.map(({ data: base64, mimeType }) => ({
        type: "image" as const,
        data: base64,
        mimeType,
      })),
    ],
  };
}
