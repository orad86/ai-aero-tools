// The subpath entry points (@orad86/ai-aero-tools/<domain>) export exactly the tools of their domain.
import { describe, expect, it } from "vitest";

import { PUBLIC_TOOL_DOMAINS } from "../../src/tools";
import * as aircraft from "../../src/domains/aircraft";
import * as airspace from "../../src/domains/airspace";
import * as flightPlanning from "../../src/domains/flight-planning";
import * as intelligence from "../../src/domains/intelligence";
import * as navigation from "../../src/domains/navigation";
import * as utilities from "../../src/domains/utilities";
import * as visualization from "../../src/domains/visualization";
import * as weather from "../../src/domains/weather";

const entryPoints: Record<string, Record<string, unknown>> = {
  weather,
  navigation,
  airspace,
  aircraft,
  flight_planning: flightPlanning,
  intelligence,
  utilities,
  visualization,
};

const names = (moduleExports: Record<string, unknown>) =>
  Object.values(moduleExports)
    .map(
      (tool) =>
        (tool as { definition?: { function?: { name?: string } } }).definition?.function?.name,
    )
    .filter(Boolean)
    .sort();

describe("domain entry points", () => {
  it.each(PUBLIC_TOOL_DOMAINS.map((domain) => [domain.id, domain] as const))("%s", (id, domain) => {
    const expected = domain.tools.map((r) => r.tool.definition.function.name).sort();
    expect(names(entryPoints[id] ?? {})).toEqual(expected);
  });
});
