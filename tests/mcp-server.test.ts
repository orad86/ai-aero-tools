import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { tools, handlers } from "../src/tools";

describe("toolOptionsFromEnv", () => {
  it("reads domains, exclusions and the hide flag", async () => {
    const { toolOptionsFromEnv } = await import("../src/mcp-options");
    const env = {
      AERO_TOOLS_DOMAINS: "weather, navigation",
      AERO_TOOLS_EXCLUDE: "get_winds_aloft",
      AERO_TOOLS_HIDE_UNCONFIGURED: "1",
    };
    expect(toolOptionsFromEnv(env)).toEqual({
      domains: ["weather", "navigation"],
      exclude: ["get_winds_aloft"],
      hideUnconfigured: true,
      env,
    });
  });

  it("defaults to every tool", async () => {
    const { toolOptionsFromEnv } = await import("../src/mcp-options");
    expect(toolOptionsFromEnv({})).toEqual({ hideUnconfigured: false, env: {} });
  });

  it("rejects an unknown domain with the valid list", async () => {
    const { toolOptionsFromEnv } = await import("../src/mcp-options");
    expect(() => toolOptionsFromEnv({ AERO_TOOLS_DOMAINS: "wether" })).toThrow(
      /Unknown AERO_TOOLS_DOMAINS value: wether.*weather/,
    );
  });
});

describe("MCP server adapter", () => {
  describe("tool registration", () => {
    it("all tools have valid definitions for MCP", () => {
      for (const toolDef of tools) {
        expect(toolDef.function.name).toBeTruthy();
        expect(typeof toolDef.function.name).toBe("string");
        expect(toolDef.function.parameters).toBeDefined();
        expect(toolDef.function.parameters.type).toBe("object");
      }
    });

    it("every tool definition has a matching handler", () => {
      for (const toolDef of tools) {
        const name = toolDef.function.name;
        expect(handlers[name]).toBeDefined();
        expect(typeof handlers[name]).toBe("function");
      }
    });

    it("exposes the 49 public tools", () => {
      expect(tools.length).toBe(49);
    });
  });

  describe("toMcpResponse", () => {
    // Import the response converter inline to test it in isolation
    function toMcpResponse(result: { success?: boolean; data?: unknown; error?: string }) {
      if (result.success === false || result.error) {
        return {
          content: [{ type: "text" as const, text: result.error || "Unknown error" }],
          isError: true,
        };
      }
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(result.data ?? result, null, 2),
          },
        ],
      };
    }

    it("converts a successful result to MCP content", () => {
      const result = { success: true, data: { value: 42 } };
      const mcp = toMcpResponse(result);
      expect(mcp.isError).toBeUndefined();
      expect(mcp.content).toHaveLength(1);
      expect(mcp.content[0].type).toBe("text");
      expect(JSON.parse(mcp.content[0].text)).toEqual({ value: 42 });
    });

    it("converts an error result to MCP error content", () => {
      const result = { success: false, error: "Missing ICAO code" };
      const mcp = toMcpResponse(result);
      expect(mcp.isError).toBe(true);
      expect(mcp.content[0].text).toBe("Missing ICAO code");
    });

    it("handles missing error message", () => {
      const result = { success: false };
      const mcp = toMcpResponse(result);
      expect(mcp.isError).toBe(true);
      expect(mcp.content[0].text).toBe("Unknown error");
    });
  });

  describe("logger stderr support", () => {
    let stderrSpy: ReturnType<typeof vi.spyOn>;
    let logSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    });

    afterEach(() => {
      stderrSpy.mockRestore();
      logSpy.mockRestore();
    });

    it("routes logs to stderr when setLogToStderr is enabled", async () => {
      const { logger, setLogToStderr, setLogLevel } = await import("../src/utils/logger");

      setLogLevel("debug");
      setLogToStderr(true);
      logger.info("test message");

      expect(stderrSpy).toHaveBeenCalled();
      const output = stderrSpy.mock.calls[0][0] as string;
      expect(output).toContain("test message");
      expect(logSpy).not.toHaveBeenCalled();

      // Clean up
      setLogToStderr(false);
    });
  });

  describe("tool invocation", () => {
    it("calculate_e6b returns expected shape through handler", async () => {
      const handler = handlers["calculate_e6b"];
      expect(handler).toBeDefined();
      const result = await handler({
        calculation: "crosswind_component",
        windDirectionDeg: 160,
        windSpeedKt: 15,
        runwayHeadingDeg: 120,
      });
      expect(result.success).toBe(true);
      expect(result.data.crosswindKt).toBeTypeOf("number");
    });
  });
});
