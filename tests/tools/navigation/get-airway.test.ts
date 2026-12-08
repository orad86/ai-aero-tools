import { beforeAll, describe, expect, it } from "vitest";

import { loadAirwayGraph } from "../../../src/data/loaders";
import { getAirwayTool } from "../../../src/tools/navigation";

beforeAll(() => loadAirwayGraph(), 60_000);

describe("get_airway", () => {
  it("returns an airway's fixes in order, with segment distances and upper limits", async () => {
    const result = await getAirwayTool.execute({ identifier: "ul53" });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const [main] = result.data.sections;
    expect(result.data.identifier).toBe("UL53");
    expect(main?.[0]?.distanceFromPreviousNm).toBeNull();
    expect(main?.[1]?.distanceFromPreviousNm).toBeGreaterThan(0);
    expect(main?.map((fix) => fix.sequence)).toEqual(main?.map((_, index) => index + 1));
    expect(result.data.notes.join(" ")).toMatch(/upper limits only/);
  });

  it("checks throughFix", async () => {
    const airway = await getAirwayTool.execute({ identifier: "UL53" });
    const fix = airway.success ? airway.data.sections[0]?.[2]?.identifier : undefined;
    expect((await getAirwayTool.execute({ identifier: "UL53", throughFix: fix })).success).toBe(
      true,
    );
    const wrong = await getAirwayTool.execute({ identifier: "UL53", throughFix: "BALMA" });
    expect(wrong.success).toBe(false);
  });

  it("fails clearly for an airway the graph does not have", async () => {
    const result = await getAirwayTool.execute({ identifier: "ZZ999" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/No airway ZZ999/);
  });

  it("rejects something that is not an airway designator", async () => {
    expect((await getAirwayTool.execute({ identifier: "UPPER LIMIT" })).success).toBe(false);
  });
});
