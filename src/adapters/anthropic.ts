// Anthropic Messages API format: tools take `input_schema`, results go back as `tool_result` blocks.

import { inputSchemaOf, type OpenAiToolDefinition, type ToolEnvelope } from "./types";

export interface AnthropicTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown> & { type: "object" };
}

export interface AnthropicToolResultBlock {
  type: "tool_result";
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}

/** Converts the `tools` export (OpenAI format) for the Anthropic Messages API `tools` parameter. */
export function toAnthropicTools(tools: readonly OpenAiToolDefinition[]): AnthropicTool[] {
  return tools.map((definition) => ({
    name: definition.function.name,
    description: definition.function.description ?? "",
    input_schema: inputSchemaOf(definition),
  }));
}

/** Wraps a tool result as the `tool_result` block that answers the model's `tool_use` block. */
export function toAnthropicToolResult(
  toolUseId: string,
  result: ToolEnvelope,
): AnthropicToolResultBlock {
  const failed = result.success === false || Boolean(result.error);
  return failed
    ? {
        type: "tool_result",
        tool_use_id: toolUseId,
        content: result.error ?? "Unknown error",
        is_error: true,
      }
    : {
        type: "tool_result",
        tool_use_id: toolUseId,
        content: JSON.stringify(result.data ?? result),
      };
}
