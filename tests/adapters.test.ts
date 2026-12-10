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

  describe("images in data.images", () => {
    const image = { mimeType: "image/png", data: "iVBORw0KGgo=", title: "Wind FL100" };
    const result = { success: true, data: { chart: "c", images: [image] } };

    it("toMcpToolResult sends each image as image content and keeps base64 out of the text", () => {
      const { content } = toMcpToolResult(result);
      expect(content[1]).toEqual({ type: "image", data: image.data, mimeType: "image/png" });
      const text = content[0]?.type === "text" ? content[0].text : "";
      expect(text).not.toContain(image.data);
      expect(JSON.parse(text)).toEqual({
        chart: "c",
        images: [{ title: "Wind FL100", mimeType: "image/png", sentAs: "image content" }],
      });
    });

    it("toAnthropicToolResult returns text and base64 image blocks", () => {
      const block = toAnthropicToolResult("tu_3", result);
      expect(block.content).toEqual([
        { type: "text", text: expect.not.stringContaining(image.data) as unknown },
        { type: "image", source: { type: "base64", media_type: "image/png", data: image.data } },
      ]);
    });

    it("leaves data alone when images are not ToolImage objects", () => {
      const odd = { success: true, data: { images: ["not-an-image"] } };
      expect(toAnthropicToolResult("tu_4", odd).content).toBe('{"images":["not-an-image"]}');
      expect(toMcpToolResult(odd).content).toHaveLength(1);
    });
  });
});
