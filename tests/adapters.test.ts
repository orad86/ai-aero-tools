import { describe, expect, it } from "vitest";

import {
  toAnthropicToolResult,
  toAnthropicTools,
  toMcpToolResult,
  toMcpTools,
} from "../src/adapters";
import { tools } from "../src/tools";

describe("format adapters", () => {
  it("toAnthropicTools converts every public tool to name / description / input_schema", () => {
    const converted = toAnthropicTools(tools);
    expect(converted).toHaveLength(tools.length);
    const e6b = converted.find((tool) => tool.name === "calculate_e6b");
    expect(e6b?.description.length).toBeGreaterThan(20);
    expect(e6b?.input_schema.type).toBe("object");
    expect(e6b?.input_schema).toHaveProperty("properties");
  });

  it("toMcpTools converts to inputSchema and gives parameterless tools an empty object schema", () => {
    const [tool] = toMcpTools([{ function: { name: "get_value" } }]);
    expect(tool).toEqual({
      name: "get_value",
      description: "",
      inputSchema: { type: "object", properties: {} },
    });
    expect(toMcpTools(tools)).toHaveLength(tools.length);
  });

  it("result helpers mark failures as errors and serialize data", () => {
    expect(toAnthropicToolResult("tu_1", { success: true, data: { a: 1 } })).toEqual({
      type: "tool_result",
      tool_use_id: "tu_1",
      content: '{"a":1}',
    });
    expect(toAnthropicToolResult("tu_2", { success: false, error: "bad input" })).toEqual({
      type: "tool_result",
      tool_use_id: "tu_2",
      content: "bad input",
      is_error: true,
    });
    expect(toMcpToolResult({ success: true, data: [1] })).toEqual({
      content: [{ type: "text", text: "[\n  1\n]" }],
    });
    expect(toMcpToolResult({ success: false })).toEqual({
      content: [{ type: "text", text: "Unknown error" }],
      isError: true,
    });
  });
});
