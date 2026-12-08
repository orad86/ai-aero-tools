import { beforeAll, describe, expect, it } from "vitest";

import { loadAirwayGraph } from "../../../src/data/loaders";
import { findAirwaysByWaypointTool } from "../../../src/tools/navigation";

beforeAll(() => loadAirwayGraph(), 60_000);

describe("find_airways_by_waypoint", () => {
  it("lists the airways through a fix, sorted, with its position", async () => {
    const result = await findAirwaysByWaypointTool.execute({ identifier: "BALMA" });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const names = result.data.airways.map((airway) => airway.identifier);
    expect(names.length).toBeGreaterThan(1);
    expect(names).toEqual([...names].sort());
    expect(result.data.latitude).toBeCloseTo(34.48, 1);
  });

  it("fails clearly when no airway passes the identifier", async () => {
    const result = await findAirwaysByWaypointTool.execute({ identifier: "QQQQQ" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/get_waypoint/);
  });

  it("rejects a missing identifier", async () => {
    expect((await findAirwaysByWaypointTool.execute({})).success).toBe(false);
  });
});
