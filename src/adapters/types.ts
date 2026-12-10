import { IMAGE_MIME_TYPES, type ImageMimeType, type ToolImage } from "../types/tool-output";

/** A tool definition in OpenAI function-calling format, as the `tools` export holds them. */
export interface OpenAiToolDefinition {
  type?: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

/** The `{ success, data, error }` envelope every tool returns. */
export interface ToolEnvelope {
  success?: boolean;
  data?: unknown;
  error?: string;
}

/** JSON Schema for a tool's input. Tools without parameters get an empty object schema. */
export function inputSchemaOf(
  definition: OpenAiToolDefinition,
): Record<string, unknown> & { type: "object" } {
  return { properties: {}, ...definition.function.parameters, type: "object" };
}

function isToolImage(value: unknown): value is ToolImage {
  if (value === null || typeof value !== "object") return false;
  const { mimeType, data } = value as Record<string, unknown>;
  return (
    IMAGE_MIME_TYPES.includes(mimeType as ImageMimeType) && typeof data === "string" && data !== ""
  );
}

/**
 * Splits `data.images` (see ToolImage) out of a result: `images` holds them for image blocks, and `data`
 * is the result with each image replaced by its title and type, so the JSON text carries no base64.
 */
export function splitImages(data: unknown): { data: unknown; images: ToolImage[] } {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return { data, images: [] };
  const record = data as Record<string, unknown>;
  const { images } = record;
  if (!Array.isArray(images) || images.length === 0 || !images.every(isToolImage))
    return { data, images: [] };
  const descriptors = images.map(({ mimeType, title }, index) => ({
    title: title ?? `image ${String(index + 1)}`,
    mimeType,
    sentAs: "image content",
  }));
  return { data: { ...record, images: descriptors }, images };
}
