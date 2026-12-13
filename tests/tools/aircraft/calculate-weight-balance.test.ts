import { describe, expect, it } from "vitest";

import {
  BUILT_IN_MODELS,
  BUILT_IN_PROFILES,
  calculateWeightBalanceTool,
} from "../../../src/tools/aircraft/calculate-weight-balance";
import { cgLimitsAt } from "../../../src/tools/aircraft/calculate-weight-balance/envelope";
import { builtInModelFor } from "../../../src/tools/aircraft/calculate-weight-balance/profiles";

const example = calculateWeightBalanceTool.meta.example as Record<string, unknown>;
const c172 = { aircraftModel: "C172S", emptyWeightLbs: 1680, emptyArmIn: 39.6 };

async function ok(args: Record<string, unknown>) {
  const result = await calculateWeightBalanceTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

async function fails(args: Record<string, unknown>) {
  const result = await calculateWeightBalanceTool.execute(args);
  if (result.success) throw new Error("expected a failure");
  return result.error;
}

const check = (data: { checks: { name: string; status: string }[] }, name: string) =>
  data.checks.find((item) => item.name === name);

describe("calculate_weight_balance", () => {
  it("weighs the example loading and matches the hand calculation", async () => {
    const data = await ok(example);
    // 1680×39.6 + 340×37 + 150×73 + 30×95 + 240×48 = 104,428 lb-in over 2,440 lbs
    expect(data.takeoffWeightLbs).toBe(2440);
    expect(data.takeoffCgIn).toBeCloseTo(42.8, 2);
    expect(data.totalMomentLbIn).toBe(104428);
    // forward limit 35.0 + 6.0 × (2440 − 1950) / 600 = 39.9 in
    const takeoff = data.conditions.find((item) => item.condition === "takeoff");
    expect(takeoff?.forwardLimitIn).toBeCloseTo(39.9, 2);
    expect(takeoff?.aftLimitIn).toBe(47.3);
    // landing: 20 gal (120 lbs) off at the fuel arm
    expect(data.landingWeightLbs).toBe(2320);
    expect(data.landingCgIn).toBeCloseTo(42.53, 2);
    const zeroFuel = data.conditions.find((item) => item.condition === "zero_fuel");
    expect(zeroFuel?.weightLbs).toBe(2200);
    expect(zeroFuel?.cgIn).toBeCloseTo(42.23, 2);
    expect(data.rampWeightLbs).toBe(2448.4);
    expect(data.isWithinLimits).toBe(true);
    expect(data.warnings).toEqual([]);
    expect(data.aircraft.source).toContain("IM.A.051");
    expect(data.limits).toEqual({
      maxRampWeightLbs: 2558,
      maxTakeoffWeightLbs: 2550,
      maxLandingWeightLbs: 2550,
      maxZeroFuelWeightLbs: undefined,
      usableFuelGal: 53,
    });
    expect(data.envelopeChartSvg).toMatch(/^<svg/);
    expect(data.formattedHtml).toContain("WITHIN LIMITS");
  });

  it("fails a CG forward of the envelope", async () => {
    const data = await ok({
      ...c172,
      emptyArmIn: 37,
      stationLoads: [{ station: "frontSeats", weightLbs: 400 }],
      fuelGal: 53,
    });
    expect(data.takeoffCgIn).toBeLessThan(39.5);
    expect(check(data, "CG at takeoff")?.status).toBe("fail");
    expect(data.isWithinLimits).toBe(false);
    expect(data.warnings.join(" ")).toContain("outside the envelope");
    expect(data.formattedHtml).toContain("OUT OF LIMITS");
  });

  it("fails a CG aft of the envelope", async () => {
    const data = await ok({
      ...c172,
      emptyWeightLbs: 1500,
      emptyArmIn: 40,
      stationLoads: [
        { station: "rearSeats", weightLbs: 400 },
        { station: "baggageA", weightLbs: 120 },
      ],
      fuelGal: 20,
    });
    expect(data.takeoffCgIn).toBeGreaterThan(47.3);
    expect(check(data, "CG at takeoff")?.status).toBe("fail");
  });

  it("fails a weight above the maximum and above the envelope", async () => {
    const data = await ok({
      ...c172,
      stationLoads: [
        { station: "frontSeats", weightLbs: 400 },
        { station: "rearSeats", weightLbs: 400 },
      ],
      fuelGal: 53,
    });
    expect(data.takeoffWeightLbs).toBe(2798);
    expect(check(data, "Takeoff weight")?.status).toBe("fail");
    expect(check(data, "CG at takeoff")?.status).toBe("fail");
    expect(check(data, "Ramp weight")?.status).toBe("fail");
  });

  it("checks station maximums and combined baggage limits", async () => {
    const single = await ok({
      ...c172,
      stationLoads: [{ station: "baggageA", weightLbs: 130 }],
      fuelGal: 20,
    });
    expect(check(single, "Baggage area 1")?.status).toBe("fail");

    const combined = await ok({
      ...c172,
      stationLoads: [
        { station: "baggageA", weightLbs: 100 },
        { station: "baggageB", weightLbs: 40 },
      ],
      fuelGal: 20,
    });
    expect(check(combined, "Baggage area 1")?.status).toBe("pass");
    expect(check(combined, "Baggage area 2")?.status).toBe("pass");
    expect(check(combined, "Baggage area 1 + Baggage area 2")?.status).toBe("fail");
  });

  it("fails fuel plus taxi fuel above the usable capacity", async () => {
    const data = await ok({ ...c172, fuelGal: 53, taxiFuelGal: 1.4 });
    expect(check(data, "Usable fuel")?.status).toBe("fail");
  });

  it("checks the landing weight when trip fuel is given (C182T: 2,950 lbs)", async () => {
    const data = await ok({
      aircraftModel: "C182T",
      emptyWeightLbs: 1970,
      emptyArmIn: 38.5,
      stationLoads: [
        { station: "frontSeats", weightLbs: 340 },
        { station: "rearSeats", weightLbs: 300 },
      ],
      fuelGal: 80,
      tripFuelGal: 10,
    });
    expect(data.takeoffWeightLbs).toBe(3090);
    expect(check(data, "Takeoff weight")?.status).toBe("pass");
    expect(check(data, "Landing weight")?.status).toBe("fail");
    const noTrip = await ok({ ...c172, fuelGal: 20 });
    expect(check(noTrip, "Landing weight")).toBeUndefined();
    expect(noTrip.landingWeightLbs).toBeNull();
  });

  it("uses a load's own arm inside the station range and refuses one outside it", async () => {
    const data = await ok({
      ...c172,
      stationLoads: [{ station: "frontSeats", weightLbs: 200, armIn: 40 }],
      fuelGal: 20,
    });
    expect(data.loads.find((item) => item.station === "frontSeats")?.momentLbIn).toBe(8000);
    const error = await fails({
      ...c172,
      stationLoads: [{ station: "frontSeats", weightLbs: 200, armIn: 50 }],
      fuelGal: 20,
    });
    expect(error).toContain("outside Pilot and front passenger (34-46 in)");
    const fixed = await fails({
      ...c172,
      stationLoads: [{ station: "rearSeats", weightLbs: 150, armIn: 20 }],
      fuelGal: 20,
    });
    expect(fixed).toContain("Rear passengers has a fixed arm of 73 in");
  });

  it("names the valid stations when a load uses an unknown one", async () => {
    const error = await fails({
      ...c172,
      stationLoads: [{ station: "cargo", weightLbs: 50 }],
      fuelGal: 20,
    });
    expect(error).toContain('Unknown station "cargo"');
    expect(error).toContain("frontSeats, rearSeats, baggageA, baggageB");
  });

  it("works with a caller profile", async () => {
    const data = await ok({
      aircraft: {
        name: "Example single",
        maxTakeoffWeightLbs: 2000,
        stations: [{ id: "seats", name: "Seats", armIn: 90, maxWeightLbs: 400 }],
        fuelArmIn: 95,
        usableFuelGal: 40,
        cgEnvelope: [
          { weightLbs: 1400, forwardLimitIn: 84, aftLimitIn: 95 },
          { weightLbs: 2000, forwardLimitIn: 88, aftLimitIn: 95 },
        ],
      },
      emptyWeightLbs: 1200,
      emptyArmIn: 86,
      stationLoads: [{ station: "seats", weightLbs: 340 }],
      fuelGal: 30,
    });
    // (1200×86 + 340×90 + 180×95) / 1720 = 87.73 in
    expect(data.takeoffWeightLbs).toBe(1720);
    expect(data.takeoffCgIn).toBeCloseTo(87.73, 2);
    expect(data.isWithinLimits).toBe(true);
    expect(data.aircraft.model).toBeUndefined();
  });

  it("rejects bad input with every problem named", async () => {
    const both = await fails({ ...c172, aircraft: BUILT_IN_PROFILES.C172S, fuelGal: 10 });
    expect(both).toContain("exactly one of aircraftModel or aircraft");
    const trip = await fails({ ...c172, fuelGal: 10, tripFuelGal: 20 });
    expect(trip).toContain("tripFuelGal cannot exceed fuelGal");
    const empty = await fails({ ...c172, emptyWeightLbs: 0, fuelGal: -1 });
    expect(empty).toContain("emptyWeightLbs");
    expect(empty).toContain("fuelGal");
    const model = await fails({ ...c172, aircraftModel: "B752", fuelGal: 10 });
    expect(model).toContain("aircraftModel");
    const envelope = await fails({
      ...c172,
      aircraftModel: undefined,
      aircraft: {
        ...BUILT_IN_PROFILES.C172S,
        cgEnvelope: [
          { weightLbs: 1950, forwardLimitIn: 48, aftLimitIn: 47.3 },
          { weightLbs: 2550, forwardLimitIn: 41, aftLimitIn: 47.3 },
        ],
      },
      fuelGal: 10,
    });
    expect(envelope).toContain("forwardLimitIn must not be aft of aftLimitIn");
  });
});

describe("built-in profiles (type-certificate data sheets)", () => {
  const limits = (model: (typeof BUILT_IN_MODELS)[number], weightLbs: number) => {
    const found = cgLimitsAt(BUILT_IN_PROFILES[model].cgEnvelope ?? [], weightLbs);
    return [found.forwardLimitIn, found.aftLimitIn];
  };

  it("C152: reproduces the POH sample loading problem (p. 6-10)", async () => {
    // empty 1,136 lbs / 34.0 thousand lb-in; 147 lbs fuel at the ramp, 5 lbs for start and taxi;
    // pilot and passenger 340 lbs; baggage area 1 52 lbs → ramp 1,675, takeoff 1,670 at 56.6
    const data = await ok({
      aircraftModel: "C152",
      emptyWeightLbs: 1136,
      emptyArmIn: 34000 / 1136,
      stationLoads: [
        { station: "frontSeats", weightLbs: 340 },
        { station: "baggageA", weightLbs: 52 },
      ],
      fuelGal: 142 / 6,
      taxiFuelGal: 5 / 6,
    });
    expect(data.rampWeightLbs).toBe(1675);
    expect(data.takeoffWeightLbs).toBe(1670);
    expect(data.totalMomentLbIn / 1000).toBeCloseTo(56.6, 1);
    expect(data.isWithinLimits).toBe(true); // full usable fuel and the ramp limit, both exactly met
    expect(limits("C152", 1300)).toEqual([31, 36.5]);
    expect(limits("C152", 1670)).toEqual([32.65, 36.5]);
    expect(BUILT_IN_PROFILES.C152.usableFuelGal).toBe(24.5);
    expect(BUILT_IN_PROFILES["C152-LR"]).toMatchObject({ usableFuelGal: 37.5, fuelArmIn: 39.5 });
  });

  it("C172S: 35.0 in at 1,950 lbs or less, 41.0 in at 2,550 lbs, aft 47.3 in (IM.A.051)", () => {
    expect(limits("C172S", 1800)).toEqual([35, 47.3]);
    expect(limits("C172S", 2550)).toEqual([41, 47.3]);
    expect(BUILT_IN_PROFILES.C172S.usableFuelGal).toBe(53);
    expect(BUILT_IN_PROFILES.C172S.maxTakeoffWeightLbs).toBe(2550);
  });

  it("C182T: 33.0 / 35.5 / 40.9 in at 2,250 / 2,700 / 3,100 lbs, aft 46.0 in (IM.A.052)", () => {
    expect(limits("C182T", 2250)).toEqual([33, 46]);
    expect(limits("C182T", 2700)).toEqual([35.5, 46]);
    expect(limits("C182T", 3100)).toEqual([40.9, 46]);
    expect(BUILT_IN_PROFILES.C182T.maxLandingWeightLbs).toBe(2950);
    // seat and baggage ranges from the 182T Pilot's Information Manual, Figure 6-5
    const stations = BUILT_IN_PROFILES.C182T.stations.map((station) => [
      station.id,
      station.armRangeIn,
    ]);
    expect(stations).toEqual([
      ["frontSeats", [32, 50]],
      ["rearSeats", undefined],
      ["baggageA", [82, 109]],
      ["baggageB", [109, 124]],
      ["baggageC", [124, 134]],
    ]);
  });

  it("PA-28-181: 82.0-93.0 in at 2,050 lbs, 88.6-93.0 in at 2,550 lbs (IM.A.234)", () => {
    expect(limits("PA-28-181", 2050)).toEqual([82, 93]);
    expect(limits("PA-28-181", 2550)).toEqual([88.6, 93]);
  });

  it.each(BUILT_IN_MODELS)("%s cites its source and runs a light loading", async (model) => {
    const profile = BUILT_IN_PROFILES[model];
    expect(profile.source?.length).toBeGreaterThan(20);
    const envelope = profile.cgEnvelope;
    if (!envelope) {
      // weights only (no published envelope): the weight checks run, the CG is not checked
      const data = await ok({
        aircraftModel: model,
        stationLoads: [{ station: profile.stations[0]?.id ?? "", weightLbs: 50000 }],
        fuelGal: 20000,
      });
      expect(data.isCgChecked).toBe(false);
      expect(data.checks.length).toBeGreaterThan(2);
      return;
    }
    const lightest = Math.min(...envelope.map((point) => point.weightLbs));
    const middle = cgLimitsAt(envelope, lightest);
    const data = await ok({
      aircraftModel: model,
      emptyWeightLbs: lightest - 300,
      emptyArmIn: (middle.forwardLimitIn + middle.aftLimitIn) / 2,
      stationLoads: [{ station: profile.stations[0]?.id ?? "", weightLbs: 170 }],
      fuelGal: 10,
    });
    expect(data.checks.length).toBeGreaterThan(3);
    expect(data.aircraft.model).toBe(model);
  });
});

describe("typical profiles (original ai-aero-tools reference values)", () => {
  it("runs the C650 on its typical empty weight, flagged as unverified", async () => {
    const data = await ok({
      aircraftModel: "C650",
      stationLoads: [{ station: BUILT_IN_PROFILES.C650.stations[0]?.id ?? "", weightLbs: 380 }],
      fuelGal: 600,
      tripFuelGal: 400,
    });
    expect(data.aircraft.isVerified).toBe(false);
    expect(data.notes.join(" ")).toMatch(/typical values/);
    expect(data.notes.join(" ")).toMatch(/empty weight/i);
    expect(data.loads[0]?.item).toMatch(/typical/);
    expect(data.conditions.length).toBeGreaterThan(1);
  });

  it("marks a verified model as verified and needs no note", async () => {
    const data = await ok({ ...c172, fuelGal: 40 });
    expect(data.aircraft.isVerified).toBe(true);
    expect(data.notes).toEqual([]);
  });

  it("maps ICAO type designators to built-in models, verified first", () => {
    expect(BUILT_IN_PROFILES.C172).toEqual(BUILT_IN_PROFILES.C172S);
    expect(builtInModelFor("C172")).toBe("C172");
    expect(builtInModelFor("c650")).toBe("C650");
    expect(builtInModelFor("P28A")).toBe("P28A");
    expect(BUILT_IN_PROFILES.P28A).toEqual(BUILT_IN_PROFILES["PA-28-181"]);
    expect(builtInModelFor("B744")).toBe("B744");
    expect(builtInModelFor("B752")).toBeNull();
  });

  it("refuses an empty weight without its arm when the profile has a CG envelope", async () => {
    const error = await fails({
      aircraftModel: "C172S",
      emptyWeightLbs: 1680,
      stationLoads: [],
      fuelGal: 40,
    });
    expect(error).toContain("emptyWeightLbs needs emptyArmIn");
  });

  it("checks weights only for a B744 given its own empty weight without an arm", async () => {
    const data = await ok({
      aircraftModel: "B744",
      emptyWeightLbs: 400000,
      stationLoads: [{ station: "payload", weightLbs: 100000 }],
      fuelGal: 50000,
      tripFuelGal: 40000,
    });
    expect(data.isCgChecked).toBe(false);
    expect(data.takeoffCgIn).toBeNull();
    expect(data.envelopeChartSvg).toBe("");
    expect(data.notes.join(" ")).toContain("CG not checked");
    expect(data.formattedHtml).toContain("CG NOT CHECKED");
  });

  it("refuses an omitted empty weight when the profile has no typical one", async () => {
    const { typicalEmpty: _unused, ...custom } = BUILT_IN_PROFILES.C650;
    const error = await fails({ aircraft: custom, stationLoads: [], fuelGal: 100 });
    expect(error).toContain("emptyWeightLbs");
  });
});

describe("profileOverrides", () => {
  it("changes a station and a limit of a built-in profile, keeps the rest, and says so", async () => {
    const data = await ok({
      ...c172,
      fuelGal: 40,
      stationLoads: [{ station: "frontSeats", weightLbs: 340 }],
      profileOverrides: {
        stations: [{ id: "frontSeats", armIn: 38 }],
        maxTakeoffWeightLbs: 2450,
      },
    });
    expect(data.aircraft.overrides).toEqual(["stations.frontSeats.armIn", "maxTakeoffWeightLbs"]);
    expect(data.notes).toContainEqual(
      expect.stringContaining("Profile changed by profileOverrides"),
    );
    const front = data.loads.find((row) => row.station === "frontSeats");
    expect(front?.armIn).toBe(38);
    expect(data.limits.maxTakeoffWeightLbs).toBe(2450);
    expect(data.limits.usableFuelGal).toBe(BUILT_IN_PROFILES.C172S.usableFuelGal);
  });

  it("adds a station with a name, and refuses one without", async () => {
    const added = await ok({
      ...c172,
      fuelGal: 40,
      stationLoads: [{ station: "cargoPod", weightLbs: 20 }],
      profileOverrides: { stations: [{ id: "cargoPod", name: "Cargo pod", armIn: 60 }] },
    });
    expect(added.loads.some((row) => row.station === "cargoPod")).toBe(true);
    const error = await fails({
      ...c172,
      fuelGal: 40,
      profileOverrides: { stations: [{ id: "cargoPod", maxWeightLbs: 50 }] },
    });
    expect(error).toContain("a new station needs name");
    const armless = await fails({
      ...c172,
      fuelGal: 40,
      stationLoads: [{ station: "cargoPod", weightLbs: 20 }],
      profileOverrides: { stations: [{ id: "cargoPod", name: "Cargo pod" }] },
    });
    expect(armless).toContain("Cargo pod has no arm");
  });

  it("takes armRangeIn as [forward, aft] and refuses a reversed or wrong-length range", async () => {
    const widened = await ok({
      ...c172,
      fuelGal: 40,
      stationLoads: [{ station: "frontSeats", weightLbs: 200, armIn: 48 }],
      profileOverrides: { stations: [{ id: "frontSeats", armRangeIn: [34, 48] }] },
    });
    expect(widened.loads.find((row) => row.station === "frontSeats")?.armIn).toBe(48);
    const reversed = await fails({
      ...c172,
      fuelGal: 40,
      profileOverrides: { stations: [{ id: "frontSeats", armRangeIn: [48, 34] }] },
    });
    expect(reversed).toContain("armRangeIn must run forward to aft");
    const tooMany = await fails({
      ...c172,
      fuelGal: 40,
      profileOverrides: { stations: [{ id: "frontSeats", armRangeIn: [34, 40, 48] }] },
    });
    expect(tooMany).toContain("armRangeIn");
  });
});
