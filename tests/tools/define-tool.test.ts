import { describe, expect, it } from "vitest";
import { z } from "zod";

import { defineTool, isDefinedTool } from "../../src/tools/define-tool";
import { createTools, createToolRegistry } from "../../src/tools";
import { crosswindTool } from "../fixtures/crosswind-tool";

describe("defineTool", () => {
  it("builds an OpenAI function definition with a draft-07 JSON Schema from the zod input", () => {
    const { definition } = crosswindTool;
    expect(definition.type).toBe("function");
    expect(definition.function.name).toBe("calculate_crosswind");
    const schema = definition.function.parameters;
    expect(schema).not.toHaveProperty("$schema");
    expect(schema.type).toBe("object");
    expect(schema.required).toEqual(["runwayHeadingDeg", "windDirectionDeg", "windSpeedKt"]);
    expect(schema.properties).toMatchObject({
      windSpeedKt: { type: "number", minimum: 0, maximum: 250, description: "Wind speed, knots" },
    });
  });

  it("runs with parsed input and wraps the result", async () => {
    const result = await crosswindTool.execute({
      runwayHeadingDeg: 270,
      windDirectionDeg: 300,
      windSpeedKt: 20,
    });
    expect(result).toEqual({
      success: true,
      data: { crosswindKt: 10, headwindKt: 17.3, gustCrosswindKt: null },
    });
  });

  it("returns every invalid field and a valid example instead of throwing", async () => {
    const result = await crosswindTool.execute({ runwayHeadingDeg: 400, windSpeedKt: "fast" });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("Invalid arguments for calculate_crosswind");
    expect(result.error).toContain("runwayHeadingDeg");
    expect(result.error).toContain("windDirectionDeg");
    expect(result.error).toContain("windSpeedKt");
    expect(result.error).toContain('Example: {"runwayHeadingDeg":270');
  });

  it("treats missing arguments as an empty object", async () => {
    const result = await crosswindTool.execute(undefined);
    expect(result.success).toBe(false);
  });

  it("turns an error thrown by run into { success: false, error }", async () => {
    const result = await crosswindTool.execute({
      runwayHeadingDeg: 90,
      windDirectionDeg: 90,
      windSpeedKt: 0,
    });
    expect(result).toEqual({ success: false, error: "Calm wind: no components to compute." });
  });

  it("drops unknown keys", async () => {
    const seen: unknown[] = [];
    const tool = defineTool({
      name: "get_echo_value",
      description: "Returns its input; used to check that unknown keys are dropped before run.",
      input: z.object({ value: z.string() }),
      example: { value: "x" },
      run: (input) => {
        seen.push(input);
        return input;
      },
    });
    await tool.execute({ value: "a", extra: 1 });
    expect(seen).toEqual([{ value: "a" }]);
  });

  it("rejects a non-snake_case name and an example that does not match the schema", () => {
    const base = {
      description: "x".repeat(40),
      input: z.object({ value: z.number() }),
      run: () => 1,
    };
    expect(() => defineTool({ ...base, name: "getValue", example: { value: 1 } })).toThrow(
      /snake_case/,
    );
    expect(() =>
      defineTool({ ...base, name: "get_value", example: { value: "one" as unknown as number } }),
    ).toThrow(/example for get_value/);
  });

  it("carries metadata, and the registry hides a tool whose requiresEnv is unset", () => {
    const keyed = defineTool({
      name: "get_keyed_value",
      description: "Needs an API key; used to check hideUnconfigured with defineTool metadata.",
      input: z.object({}),
      example: {},
      requiresEnv: ["SOME_API_KEY"],
      network: ["api.example.com"],
      run: () => 1,
    });
    expect(isDefinedTool(keyed)).toBe(true);
    expect(keyed.meta).toMatchObject({
      requiresEnv: ["SOME_API_KEY"],
      network: ["api.example.com"],
      example: {},
    });

    const domains = [
      { id: "utilities" as const, label: "U", description: "U", tools: [{ tool: keyed }] },
    ];
    expect(createToolRegistry(domains).tools).toHaveLength(1);
    expect(isDefinedTool({ definition: {}, execute: () => 1 })).toBe(false);
    expect(createTools({ hideUnconfigured: true, env: {} }).tools.length).toBe(49); // get_notams needs a key
  });
});
