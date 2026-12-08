import { describe, expect, it } from "vitest";

import { getNavaidTool } from "../../../src/tools/navigation";

describe("get_navaid", () => {
  it("finds a navaid in the bundled database, without frequencies", async () => {
    const result = await getNavaidTool.execute({ identifier: "BGN" });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.navaids[0]).toMatchObject({ identifier: "BGN", kind: "ndb" });
    expect(result.data.notes.join(" ")).toMatch(/Frequencies/);
  }, 60_000);

  it("applies the kind filter", async () => {
    const result = await getNavaidTool.execute({ identifier: "BGN", kind: "vhf_navaid" });
    expect(result.success).toBe(false);
  });

  it("does not return a fix as a navaid", async () => {
    const result = await getNavaidTool.execute({ identifier: "BALMA" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/get_waypoint/);
  });

  it("ranks same-named navaids by distance from a given position", async () => {
    const result = await getNavaidTool.execute({
      identifier: "KEA",
      latitude: 37.5,
      longitude: 24.3,
    });
    expect(result.success && result.data.navaids[0]?.distanceNm).toBeLessThan(10);
  });

  it("rejects an empty identifier", async () => {
    expect((await getNavaidTool.execute({ identifier: "" })).success).toBe(false);
  });
});
