// Anthropic Messages API format: tools take `input_schema`, results go back as `tool_result` blocks.

import type { ImageMimeType } from "../types/tool-output";
import { inputSchemaOf, splitImages, type OpenAiToolDefinition, type ToolEnvelope } from "./types";

export interface AnthropicTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown> & { type: "object" };
}

/** Content of a tool_result that carries images: the JSON text first, then one block per image. */
export type AnthropicToolResultContent =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: ImageMimeType; data: string } };

export interface AnthropicToolResultBlock {
  type: "tool_result";
  tool_use_id: string;
  /** A string, or text and image blocks when the result has `data.images`. */
  content: string | AnthropicToolResultContent[];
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

/**
 * Wraps a tool result as the `tool_result` block that answers the model's `tool_use` block. A result
 * with `data.images` gets text and image content blocks, so the model sees the images.
 */
export function toAnthropicToolResult(
  toolUseId: string,
  result: ToolEnvelope,
): AnthropicToolResultBlock {
  const failed = result.success === false || Boolean(result.error);
  if (failed)
    return {
      type: "tool_result",
      tool_use_id: toolUseId,
      content: result.error ?? "Unknown error",
      is_error: true,
    };
  const { data, images } = splitImages(result.data ?? result);
  const text = JSON.stringify(data);
  if (images.length === 0) return { type: "tool_result", tool_use_id: toolUseId, content: text };
  return {
    type: "tool_result",
    tool_use_id: toolUseId,
    content: [
      { type: "text", text },
      ...images.map(({ data: base64, mimeType }) => ({
        type: "image" as const,
        source: { type: "base64" as const, media_type: mimeType, data: base64 },
      })),
    ],
  };
}
