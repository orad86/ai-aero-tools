// defineTool: the one way to declare a tool. The zod input schema gives the JSON Schema the
// model sees, validates the arguments it sends, and types `run`. Errors become
// `{ success: false, error }`, so `run` holds only the tool's own logic.

import { z } from "zod";

/** What every tool returns. */
export type ToolResult<TData> = { success: true; data: TData } | { success: false; error: string };

/** A JSON Schema object, as the OpenAI `parameters` field and the MCP `inputSchema` field expect. */
export type JsonSchemaObject = Record<string, unknown> & { type: "object" };

export interface ToolMeta<TInput extends z.ZodObject> {
  /**
   * Environment variables the tool cannot work without (it degrades without optional ones; list none).
   * An entry "A|B" is met by either variable.
   */
  requiresEnv: readonly string[];
  /** Environment variables that change what the tool does when set (a better source, a tile server). */
  optionalEnv: readonly string[];
  /** Hosts the tool calls. Empty for pure tools. */
  network: readonly string[];
  /** Valid input that shows typical use. Used by the docs and the isolation test. */
  example: z.input<TInput>;
  input: TInput;
}

export interface ToolSpec<TInput extends z.ZodObject, TData> {
  /** snake_case, `<verb>_<noun>`; see docs/conventions.md. */
  name: string;
  /** Purpose, key inputs, output shape, and optionally "Pairs well with:". See docs/conventions.md. */
  description: string;
  input: TInput;
  example: z.input<TInput>;
  requiresEnv?: readonly string[];
  optionalEnv?: readonly string[];
  network?: readonly string[];
  /** The tool's logic. Receives parsed input (defaults applied). Throw an Error with an actionable message to fail. */
  run: (input: z.output<TInput>) => TData | Promise<TData>;
}

export interface DefinedTool<TInput extends z.ZodObject, TData> {
  definition: {
    type: "function";
    function: { name: string; description: string; parameters: JsonSchemaObject };
  };
  /** Validates `args`, runs the tool, and never throws. */
  execute: (args: unknown) => Promise<ToolResult<TData>>;
  meta: ToolMeta<TInput>;
}

const TOOL_NAME = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/;

/** JSON Schema (draft-07) for what a caller may send, without the `$schema` key. */
export function inputJsonSchema(input: z.ZodObject): JsonSchemaObject {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
    // zod writes a discriminated union as oneOf, which OpenAI's strict mode does not support.
    override: ({ jsonSchema }) => {
      if (!jsonSchema.oneOf) return;
      jsonSchema.anyOf = jsonSchema.oneOf;
      delete jsonSchema.oneOf;
    },
  });
  return { ...schema, type: "object" };
}

/** A readable message for invalid arguments, ending with a valid example the caller can copy. */
export function formatInputError(name: string, error: z.ZodError, example: unknown): string {
  return `Invalid arguments for ${name}:\n${z.prettifyError(error)}\nExample: ${JSON.stringify(example)}`;
}

export function defineTool<TInput extends z.ZodObject, TData>(
  spec: ToolSpec<TInput, TData>,
): DefinedTool<TInput, TData> {
  if (!TOOL_NAME.test(spec.name)) {
    throw new Error(
      `Tool name "${spec.name}" must be snake_case with at least two words, e.g. get_metar_taf.`,
    );
  }
  const exampleCheck = spec.input.safeParse(spec.example);
  if (!exampleCheck.success) {
    throw new Error(
      `The example for ${spec.name} does not match its input schema:\n${z.prettifyError(exampleCheck.error)}`,
    );
  }

  const execute = async (args: unknown): Promise<ToolResult<TData>> => {
    const parsed = spec.input.safeParse(args ?? {});
    if (!parsed.success) {
      return { success: false, error: formatInputError(spec.name, parsed.error, spec.example) };
    }
    try {
      return { success: true, data: await spec.run(parsed.data) };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  };

  return {
    definition: {
      type: "function",
      function: {
        name: spec.name,
        description: spec.description,
        parameters: inputJsonSchema(spec.input),
      },
    },
    execute,
    meta: {
      requiresEnv: spec.requiresEnv ?? [],
      optionalEnv: spec.optionalEnv ?? [],
      network: spec.network ?? [],
      example: spec.example,
      input: spec.input,
    },
  };
}

/** True for tools built with defineTool (they carry metadata). */
export function isDefinedTool(tool: unknown): tool is DefinedTool<z.ZodObject, unknown> {
  return (
    typeof tool === "object" &&
    tool !== null &&
    "meta" in tool &&
    "definition" in tool &&
    "execute" in tool
  );
}
