import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  tools,
  handlers,
  toolDomains,
  createTools,
  createToolRegistry,
  filterToolDomains,
} from "../../src/tools";

const PUBLIC_TOOL_COUNT = 55;

describe("public tool registration", () => {
  it(`registers exactly ${PUBLIC_TOOL_COUNT} tools, each with a handler`, () => {
    expect(tools).toHaveLength(PUBLIC_TOOL_COUNT);
    expect(Object.keys(handlers)).toHaveLength(PUBLIC_TOOL_COUNT);
    for (const tool of tools) {
      expect(tool.function.name).toMatch(/^[a-z][a-zA-Z0-9_]*$/);
      expect(typeof handlers[tool.function.name]).toBe("function");
    }
  });

  it("has unique tool names", () => {
    const names = tools.map((t) => t.function.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("contains no ops tools", () => {
    const names = tools.map((t) => t.function.name);
    for (const opsName of [
      "now",
      "create_flight",
      "send_email",
      "create_document",
      "search_web",
      "jeppesen_rag_search",
      "update_flight",
    ]) {
      expect(names).not.toContain(opsName);
      expect(handlers).not.toHaveProperty(opsName);
    }
  });

  it("has no instance-bound parameters (flightId, userId, sessionId, documentId)", () => {
    for (const tool of tools) {
      const properties = Object.keys(
        (tool.function.parameters as { properties?: object })?.properties ?? {},
      );
      expect(
        properties.filter((p) => /^(flightId|userId|sessionId|documentId)$/.test(p)),
        tool.function.name,
      ).toEqual([]);
    }
  });

  it("groups tools into 8 domains with unique ids, labels and descriptions", () => {
    expect(toolDomains.map((d) => d.id)).toEqual([
      "weather",
      "navigation",
      "airspace",
      "aircraft",
      "flight_planning",
      "intelligence",
      "utilities",
      "visualization",
    ]);
    for (const domain of toolDomains) {
      expect(domain.label && domain.description).toBeTruthy();
      expect(domain.tools.length).toBeGreaterThan(0);
    }
  });
});

describe("createTools", () => {
  it("keeps only the requested domains", () => {
    const { tools: weather } = createTools({ domains: ["weather"] });
    expect(weather).toHaveLength(11);
    expect(weather.map((t) => t.function.name)).toContain("get_metar_taf");
  });

  it("leaves out excluded tools", () => {
    const { tools: subset, handlers: subsetHandlers } = createTools({
      exclude: ["get_winds_aloft"],
    });
    expect(subset).toHaveLength(PUBLIC_TOOL_COUNT - 1);
    expect(subsetHandlers).not.toHaveProperty("get_winds_aloft");
  });

  it("hides only get_notams and search_knowledge_base without their keys", () => {
    const listed = (env: Record<string, string>) =>
      createTools({ hideUnconfigured: true, env }).tools.map((tool) => tool.function.name);
    const knowledgeBase = { AERO_KNOWLEDGE_BASE_URL: "u", AERO_KNOWLEDGE_BASE_API_KEY: "k" };
    expect(listed({})).toHaveLength(PUBLIC_TOOL_COUNT - 2);
    expect(listed({})).not.toContain("get_notams");
    expect(listed({})).not.toContain("search_knowledge_base");
    expect(listed({ SKYLINK_NOTAM_API_KEY: "k", ...knowledgeBase })).toHaveLength(
      PUBLIC_TOOL_COUNT,
    );
    expect(listed({ NOTAMIFY_API_KEY: "k" })).toContain("get_notams");
    expect(listed({ AERO_KNOWLEDGE_BASE_URL: "u" })).not.toContain("search_knowledge_base");
    expect(createTools({ env: {} }).tools).toHaveLength(PUBLIC_TOOL_COUNT);
  });

  it("hides a tool whose required key is missing, only when asked", () => {
    const domains = toolDomains.slice(0, 1).map((domain) => ({
      ...domain,
      tools: domain.tools.map((registration, index) =>
        index === 0 ? { ...registration, requiresEnv: ["EXAMPLE_KEY"] } : registration,
      ),
    }));
    const first = domains[0]?.tools[0]?.tool.definition.function.name ?? "";
    const names = (env: Record<string, string>) =>
      filterToolDomains(domains, { hideUnconfigured: true, env }).flatMap((domain) =>
        domain.tools.map((registration) => registration.tool.definition.function.name),
      );
    expect(names({})).not.toContain(first);
    expect(names({ EXAMPLE_KEY: "k" })).toContain(first);
  });

  it("drops domains left empty by the filters", () => {
    const { toolDomains: domains } = createTools({
      exclude: ["get_sunrise_sunset", "sunset_sunrise"],
    });
    expect(domains.map((d) => d.id)).not.toContain("utilities");
  });
});

describe("createToolRegistry", () => {
  const tool = (name: string) => ({
    definition: { function: { name } },
    execute: async () => ({ success: true }),
  });

  it("registers aliases to the same handler", () => {
    const { handlers: h } = createToolRegistry([
      {
        id: "utilities",
        label: "U",
        description: "u",
        tools: [{ tool: tool("a"), aliases: ["b"] }],
      },
    ]);
    expect(h.b).toBe(h.a);
  });

  it("rejects a duplicate tool name", () => {
    expect(() =>
      createToolRegistry([
        {
          id: "utilities",
          label: "U",
          description: "u",
          tools: [{ tool: tool("a") }, { tool: tool("a") }],
        },
      ]),
    ).toThrow(/Duplicate tool name "a"/);
  });
});

describe("core / ops boundary", () => {
  // The public package is everything outside src/ops, so nothing there may reach into it.
  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const path = join(dir, entry);
      if (statSync(path).isDirectory())
        return path.endsWith("/ops") || path.endsWith("/data") ? [] : sourceFiles(path);
      return path.endsWith(".ts") ? [path] : [];
    });
  }

  it("no core file imports from src/ops, statically or dynamically", () => {
    const offenders = sourceFiles(join(__dirname, "../../src")).filter((file) =>
      /(?:from|import\(|require\()\s*["'][^"']*\/ops(?:\/|["'])/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
