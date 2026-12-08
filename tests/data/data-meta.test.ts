import { describe, it, expect } from "vitest";
import { airacCycleAt } from "../../src/utils/airac-cycle";
import { DATASETS, dataProvenance } from "../../src/data/data-meta";
import { getAirwayGraph, loadAirwayGraph } from "../../src/data/loaders";

describe("airacCycleAt", () => {
  it.each([
    ["2020-01-02", "2001", "2020-01-02"],
    ["2020-12-31", "2014", "2020-12-31"],
    ["2021-01-27", "2014", "2020-12-31"],
    ["2021-01-28", "2101", "2021-01-28"],
    ["2025-01-23", "2501", "2025-01-23"],
    ["2026-01-22", "2601", "2026-01-22"],
    ["2026-05-03", "2604", "2026-04-16"],
    ["2026-05-14", "2605", "2026-05-14"],
  ])("%s is in cycle %s (effective %s)", (date, ident, effectiveDate) => {
    expect(airacCycleAt(new Date(`${date}T12:00:00Z`))).toEqual({ ident, effectiveDate });
  });
});

describe("dataProvenance", () => {
  it("is fresh within two AIRAC cycles of the build", () => {
    const provenance = dataProvenance("airwayGraph", new Date("2026-06-01T00:00:00Z"));
    expect(provenance).toEqual({
      dataSource: "bundled_airway_graph",
      dataBuiltAt: DATASETS.airwayGraph.builtAt,
      airacCycle: "2604",
      staleData: null,
    });
  });

  it("warns once aeronautical data is more than two cycles old", () => {
    const provenance = dataProvenance("airwayGraph", new Date("2026-12-07T00:00:00Z"));
    expect(provenance.staleData?.cyclesBehind).toBe(8);
    expect(provenance.staleData?.warning).toMatch(
      /8 AIRAC cycles old.*Not for operational navigation/,
    );
  });

  it("never flags non-aeronautical data as stale", () => {
    const provenance = dataProvenance("airports", new Date("2030-01-01T00:00:00Z"));
    expect(provenance.airacCycle).toBeNull();
    expect(provenance.staleData).toBeNull();
  });
});

describe("loaders", () => {
  it("does not load the airway graph until asked", () => {
    expect(() => getAirwayGraph()).toThrow(/not loaded/);
  });

  it("records the same build date as the graph itself", async () => {
    const graph = await loadAirwayGraph();
    expect(getAirwayGraph()).toBe(graph);
    expect(DATASETS.airwayGraph.builtAt).toBe(graph.meta.generatedAt);
  }, 60_000);
});
