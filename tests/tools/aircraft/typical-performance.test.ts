import { describe, expect, it } from "vitest";
import {
  typicalCruiseFuelFlow,
  typicalCruiseFuelFlowPph,
} from "../../../src/tools/aircraft/typical-performance";
import { EUROCONTROL_FUEL_FLOW_PPH } from "../../../src/data/typical-fuel-flow";

describe("typical cruise fuel flow", () => {
  it("takes a jet from the EUROCONTROL table and cites it", () => {
    expect(typicalCruiseFuelFlow("B744")).toMatchObject({ pph: 21130 });
    expect(typicalCruiseFuelFlow("b748")?.source).toContain("EUROCONTROL");
    expect(typicalCruiseFuelFlowPph("A388")).toBe(28040);
  });

  it("keeps the original table for props and types EUROCONTROL lacks", () => {
    expect(typicalCruiseFuelFlow("C172")).toMatchObject({ pph: 54 });
    expect(typicalCruiseFuelFlow("C172")?.source).not.toContain("EUROCONTROL");
    expect(typicalCruiseFuelFlowPph("CONC")).toBeNull();
    expect(typicalCruiseFuelFlowPph(null)).toBeNull();
  });

  it("bundles every EUROCONTROL jet type with a plausible flow", () => {
    const flows = Object.values(EUROCONTROL_FUEL_FLOW_PPH);
    expect(flows.length).toBeGreaterThanOrEqual(150);
    for (const pph of flows) expect(pph).toBeGreaterThan(300);
    for (const pph of flows) expect(pph).toBeLessThan(40000);
  });
});
