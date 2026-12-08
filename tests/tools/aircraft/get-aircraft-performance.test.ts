import { afterEach, describe, expect, it, vi } from "vitest";

import { getAircraftPerformanceTool } from "../../../src/tools/aircraft/get-aircraft-performance";

function stubNinjas(reply: { status: number; body?: unknown } | Error) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      calls.push(url);
      if (reply instanceof Error) return Promise.reject(reply);
      return Promise.resolve(
        new Response(JSON.stringify(reply.body ?? []), { status: reply.status }),
      );
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function ok(args: Record<string, unknown>) {
  const result = await getAircraftPerformanceTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

const skyhawk = {
  manufacturer: "Cessna",
  model: "172 Skyhawk",
  engine_type: "piston",
  max_speed_knots: "163",
  cruise_speed_knots: "124",
  ceiling_ft: "13500",
  takeoff_ground_run_ft: "960",
  landing_ground_roll_ft: "575",
  gross_weight_lbs: "2450",
  empty_weight_lbs: "1691",
  range_nautical_miles: "",
  length_ft: "27.2",
  height_ft: "8.9",
  wing_span_ft: "36.1",
};

describe("get_aircraft_performance", () => {
  it("returns the FAA characteristics for an exact designator, with a note when no key is set", async () => {
    vi.stubEnv("API_NINJAS_KEY", "");
    const calls = stubNinjas({ status: 500 });
    const data = await ok({ aircraftType: "c172" });
    expect(data.matches).toHaveLength(1);
    expect(data.matches[0]).toMatchObject({
      icaoType: "C172",
      manufacturer: "CESSNA",
      engineType: "Piston",
      engineCount: 1,
      approachCategory: "A",
      approachSpeedKt: 62,
      maxTakeoffWeightLbs: 2550,
      wakeTurbulenceCategory: "Light",
      performanceVariants: [],
      source: "FAA Aircraft Characteristics Database",
    });
    expect(data.summaries[0]).toContain("[C172] CESSNA");
    expect(data.notes[0]).toContain("API_NINJAS_KEY");
    expect(data.metadata.dataSource).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("searches by name when the text is not a designator, designators first", async () => {
    vi.stubEnv("API_NINJAS_KEY", "");
    const data = await ok({ aircraftType: "737", maxResults: 20 });
    const types = data.matches.map((match) => match.icaoType);
    expect(types).toContain("B738");
    expect(types).toContain("B37M");
    const narrowed = await ok({ aircraftType: "boeing 737", maxResults: 3 });
    expect(narrowed.matches).toHaveLength(3);
  });

  it("filters by manufacturer", async () => {
    vi.stubEnv("API_NINJAS_KEY", "");
    const result = await getAircraftPerformanceTool.execute({
      aircraftType: "737",
      manufacturer: "Airbus",
    });
    expect(result.success).toBe(false);
  });

  it("turns 'N/A' approach speeds in the bundled data into null", async () => {
    vi.stubEnv("API_NINJAS_KEY", "");
    const data = await ok({ aircraftType: "V22" });
    expect(data.matches[0]?.approachSpeedKt).toBeNull();
  });

  it("adds every API Ninjas variant to the first match, parsing its string numbers", async () => {
    vi.stubEnv("API_NINJAS_KEY", "test-key");
    const cutlass = { ...skyhawk, model: "172 RG II Cutlass", cruise_speed_knots: 140 };
    const calls = stubNinjas({ status: 200, body: [cutlass, skyhawk] });
    const data = await ok({ aircraftType: "C172" });
    expect(calls[0]).toContain("model=172");
    expect(calls[0]).toContain("manufacturer=cessna");
    const variants = data.matches[0]?.performanceVariants ?? [];
    expect(variants.map((variant) => variant.matchedAircraft)).toEqual([
      "Cessna 172 RG II Cutlass",
      "Cessna 172 Skyhawk",
    ]);
    expect(variants[1]).toEqual({
      source: "API Ninjas",
      matchedAircraft: "Cessna 172 Skyhawk",
      cruiseSpeedKt: 124,
      maxSpeedKt: 163,
      ceilingFt: 13500,
      rangeNm: null,
      takeoffGroundRunFt: 960,
      landingGroundRollFt: 575,
      emptyWeightLbs: 1691,
      grossWeightLbs: 2450,
      usefulLoadLbs: 759,
    });
    // the designator covers both variants, so the summary gives the range
    expect(data.summaries[0]).toContain("cruise 124-140 kt");
    // the typical fuel flow from the original reference table, flagged in notes
    expect(data.matches[0]?.typicalCruiseFuelFlowPph).toBe(54);
    expect(data.notes).toHaveLength(1);
    expect(data.notes[0]).toMatch(/^Typical cruise fuel flow/);
  });

  it("answers from API Ninjas alone when the FAA data has no match", async () => {
    vi.stubEnv("API_NINJAS_KEY", "test-key");
    stubNinjas({ status: 200, body: [{ ...skyhawk, manufacturer: "Example", model: "Mk 1" }] });
    const data = await ok({ aircraftType: "Example Mk 1" });
    expect(data.matches[0]).toMatchObject({ icaoType: null, model: "Mk 1", source: "API Ninjas" });
  });

  it("keeps the FAA data and says why when API Ninjas fails", async () => {
    vi.stubEnv("API_NINJAS_KEY", "test-key");
    stubNinjas({ status: 502 });
    const data = await ok({ aircraftType: "C172" });
    expect(data.matches[0]?.performanceVariants).toEqual([]);
    expect(data.notes[0]).toContain("API Ninjas unavailable (API Ninjas answered HTTP 502)");
  });

  it("fails with a hint when nothing matches", async () => {
    vi.stubEnv("API_NINJAS_KEY", "");
    const result = await getAircraftPerformanceTool.execute({ aircraftType: "zzzz nothing" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("Try the ICAO type designator");
  });

  it("rejects bad input", async () => {
    const result = await getAircraftPerformanceTool.execute({ aircraftType: "C", maxResults: 50 });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("aircraftType");
    expect(result.error).toContain("maxResults");
  });
});
