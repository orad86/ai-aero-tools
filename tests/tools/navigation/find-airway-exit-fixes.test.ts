import { beforeAll, describe, expect, it } from "vitest";

import { loadAirwayGraph } from "../../../src/data/loaders";
import { findAirwayEntryFixesTool, findAirwayExitFixesTool } from "../../../src/tools/navigation";

beforeAll(() => loadAirwayGraph(), 60_000);

describe("find_airway_exit_fixes / find_airway_entry_fixes", () => {
  it("ranks exit fixes toward the destination, each with its airways", async () => {
    const result = await findAirwayExitFixesTool.execute({
      departureIcao: "lclk",
      destinationIcao: "LGAV",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    const [best] = result.data.fixes;
    expect(result.data.airport.icao).toBe("LCLK");
    expect(best?.alignmentDeflectionDeg).toBeLessThan(90);
    expect(best?.airways.length).toBeGreaterThan(0);
    expect(result.data.notes.join(" ")).toMatch(/not published SIDs or STARs/);
  });

  it("ranks entry fixes on the inbound side", async () => {
    const result = await findAirwayEntryFixesTool.execute({
      destinationIcao: "LGAV",
      departureIcao: "LCLK",
      maxResults: 3,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.fixes).toHaveLength(3);
    expect(result.data.fixes[0]?.alignmentDeflectionDeg).toBeLessThan(90);
  });

  it("has no alignment without the other end", async () => {
    const result = await findAirwayExitFixesTool.execute({ departureIcao: "LCLK" });
    expect(result.success && result.data.fixes[0]?.alignmentDeflectionDeg).toBeNull();
  });

  it("fails clearly for an unknown airport", async () => {
    const result = await findAirwayExitFixesTool.execute({ departureIcao: "ZZZZ" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/Unknown airport ZZZZ/);
  });

  it("rejects a malformed ICAO code and maxResults out of range", async () => {
    expect((await findAirwayExitFixesTool.execute({ departureIcao: "LCLKX" })).success).toBe(false);
    expect(
      (await findAirwayExitFixesTool.execute({ departureIcao: "LCLK", destinationIcao: "lclk" }))
        .success,
    ).toBe(false);
    expect(
      (await findAirwayEntryFixesTool.execute({ destinationIcao: "LGAV", maxResults: 50 })).success,
    ).toBe(false);
  });
});
