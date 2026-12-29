// Each reviewed public tool works alone: fresh module state, its own example input, the network
// failing, and no other tool called. It must answer with the { success, data | error } envelope.

import { afterEach, describe, expect, it, vi } from "vitest";

import { REVIEWED_TOOLS } from "../../src/tools/review-status";
import type { ToolModule } from "../../src/tools/registry";
import { isDefinedTool } from "../../src/tools/define-tool";
import { crosswindTool } from "../fixtures/crosswind-tool";

// The one client that does not go through fetch.
vi.mock("../../src/utils/quick-connect", () => ({
  quickConnectGet: async () => new Response("unavailable", { status: 503 }),
}));

async function freshPublicTools(): Promise<ToolModule[]> {
  vi.resetModules();
  const { PUBLIC_TOOL_DOMAINS } = await import("../../src/tools");
  return PUBLIC_TOOL_DOMAINS.flatMap((domain) =>
    domain.tools.map((registration) => registration.tool),
  );
}

function expectEnvelope(result: unknown) {
  expect(result).toBeTypeOf("object");
  const envelope = result as { success: unknown; data?: unknown; error?: unknown };
  expect(typeof envelope.success).toBe("boolean");
  if (envelope.success) expect(envelope).toHaveProperty("data");
  else expect(typeof envelope.error).toBe("string");
}

describe("isolation (reviewed public tools)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(REVIEWED_TOOLS.map((name) => [name]))("%s runs alone on its example", async (name) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("unavailable", { status: 503 })),
    );
    const all = await freshPublicTools();
    const tool = all.find((candidate) => candidate.definition.function.name === name);
    expect(tool, `${name} is not in the public registry`).toBeDefined();
    if (!tool || !isDefinedTool(tool)) throw new Error(`${name} must be built with defineTool`);

    const others = all.filter((candidate) => candidate !== tool && candidate.execute);
    const spies = others.map((other) => vi.spyOn(other as { execute: () => unknown }, "execute"));

    expectEnvelope(await tool.execute(tool.meta.example));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("the fixture tool runs alone on its example", async () => {
    expectEnvelope(await crosswindTool.execute(crosswindTool.meta.example));
  });
});
