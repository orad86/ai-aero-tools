// Every public tool's input schema must be one that strict clients accept. The Claude API refuses the
// draft-07 tuple form (`items: [a, b]`, `additionalItems`) and drops the whole tool, which is how
// calculate_weight_balance once vanished from hosted Claude clients.

import { describe, expect, it } from "vitest";

import { tools } from "../../src/tools";

/** JSON paths (e.g. `aircraft.properties.stations.items`) where `items` is an array or `additionalItems` is set. */
function tupleForms(schema: unknown, path: string, found: string[]): string[] {
  if (Array.isArray(schema)) {
    schema.forEach((item, index) => tupleForms(item, `${path}[${String(index)}]`, found));
    return found;
  }
  if (schema === null || typeof schema !== "object") return found;
  for (const [key, value] of Object.entries(schema)) {
    if (key === "items" && Array.isArray(value)) found.push(`${path}.items`);
    if (key === "additionalItems") found.push(`${path}.additionalItems`);
    tupleForms(value, path ? `${path}.${key}` : key, found);
  }
  return found;
}

describe("tool input schemas", () => {
  it.each(tools.map((tool) => [tool.function.name, tool.function.parameters] as const))(
    "%s has no tuple-form arrays",
    (_name, parameters) => {
      expect(tupleForms(parameters, "", [])).toEqual([]);
    },
  );

  it("finds a tuple form when one is there", () => {
    expect(tupleForms({ properties: { a: { items: [{}, {}] } } }, "", [])).toEqual([
      "properties.a.items",
    ]);
  });
});
