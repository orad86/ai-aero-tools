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
