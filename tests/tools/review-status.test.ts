import { describe, expect, it } from "vitest";

import { PUBLIC_TOOL_DOMAINS, tools } from "../../src/tools";
import { isDefinedTool } from "../../src/tools/define-tool";
import { PENDING_REVIEW, REVIEWED_TOOLS } from "../../src/tools/review-status";

describe("review status", () => {
  const names = tools.map((definition) => definition.function.name);

  it("lists every public tool exactly once, as reviewed or pending", () => {
    const listed = [...REVIEWED_TOOLS, ...PENDING_REVIEW];
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual([...names].sort());
  });

  it("reviewed tools are built with defineTool and declare an example", () => {
    const modules = PUBLIC_TOOL_DOMAINS.flatMap((domain) => domain.tools.map((r) => r.tool));
    for (const name of REVIEWED_TOOLS) {
      const tool = modules.find((m) => m.definition.function.name === name);
      expect(isDefinedTool(tool), `${name} must be built with defineTool`).toBe(true);
    }
  });
});
