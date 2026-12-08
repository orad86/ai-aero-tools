import { describe, expect, it } from "vitest";

import { tools } from "../../src/tools";
import { REVIEWED_TOOLS } from "../../src/tools/review-status";
import { contractViolations } from "../helpers/tool-contract";
import { crosswindTool } from "../fixtures/crosswind-tool";

const reviewed = tools.filter((definition) => REVIEWED_TOOLS.includes(definition.function.name));

describe("generic contract (reviewed public tools)", () => {
  it.each(reviewed.map((definition) => [definition.function.name, definition] as const))(
    "%s",
    (_name, definition) => {
      expect(contractViolations(definition)).toEqual([]);
    },
  );

  it("every tool named after 'Pairs well with:' is a public tool", () => {
    const publicNames = new Set(tools.map((definition) => definition.function.name));
    for (const definition of reviewed) {
      const pairs = /Pairs well with: ([^.]*)\./.exec(definition.function.description ?? "")?.[1];
      const named = (pairs ?? "").match(/\b[a-z0-9]+(?:_[a-z0-9]+)+\b/g) ?? [];
      for (const name of named)
        expect(publicNames, `${definition.function.name} → ${name}`).toContain(name);
    }
  });

  it("the fixture tool passes", () => {
    expect(contractViolations(crosswindTool.definition)).toEqual([]);
  });
});

describe("contract checks catch violations", () => {
  const definition = (name: string, description: string, properties: Record<string, unknown>) => ({
    function: { name, description, parameters: { type: "object", properties } },
  });

  it("flags names, descriptions and parameters that break the conventions", () => {
    const violations = contractViolations(
      definition("fetch_thing", "Short. You MUST call create_document after this.", {
        flightId: { type: "string" },
        icao_code: { type: "string" },
        cruiseAltitude: { type: "number" },
        legs: {
          type: "array",
          items: { type: "object", properties: { distance: { type: "number" } } },
        },
      }),
    );
    expect(violations).toEqual([
      'name "fetch_thing" does not follow <verb>_<noun> with an allowed verb',
      "description commands the agent's workflow",
      "description mentions ops-only tool create_document",
      "flightId: instance-bound parameter",
      "icao_code: not camelCase",
      "cruiseAltitude: quantity without a unit suffix",
      "legs[].distance: quantity without a unit suffix",
    ]);
  });

  it("flags a too-short description", () => {
    expect(contractViolations(definition("get_value", "Too short.", {}))).toContain(
      "description is shorter than 40 characters",
    );
  });
});
