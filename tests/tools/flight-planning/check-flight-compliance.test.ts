import { describe, expect, it } from "vitest";

import { checkFlightComplianceTool } from "../../../src/tools/flight-planning/check-flight-compliance";

const ifr = {
  flightRules: "IFR",
  destinationForecast: { ceilingFt: 3000, visibilitySm: 5 },
  fuelOnboardLbs: 600,
  tripFuelLbs: 300,
  alternateFuelLbs: 80,
  cruiseFuelFlowPph: 120,
};

async function ok(args: Record<string, unknown>) {
  const result = await checkFlightComplianceTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("check_flight_compliance", () => {
  it("needs no alternate when the 1-2-3 rule is met: 2000 ft above the airport, 3 SM", async () => {
    const data = await ok({ ...ifr, destinationForecast: { ceilingFt: 2000, visibilitySm: 3 } });
    expect(data.isAlternateRequired).toBe(false);
    expect(data.fuel.alternateLbs).toBe(0);
    expect(data.fuel.reserveMin).toBe(45);
    expect(data.fuel.reserveLbs).toBe(90); // 120 pph × 45 min
    expect(data.fuel.totalLbs).toBe(390);
    expect(data.isCompliant).toBe(true);
  });

  it("requires an alternate below 2000 ft, and fails when none is filed", async () => {
    const data = await ok({ ...ifr, destinationForecast: { ceilingFt: 1900, visibilitySm: 5 } });
    expect(data.isAlternateRequired).toBe(true);
    expect(data.alternateRequiredReason).toContain("ceiling 1900 ft");
    expect(data.checks[0]?.status).toBe("fail");
    expect(data.isCompliant).toBe(false);
    expect(data.recommendations).toContain("File an alternate airport.");
    expect(data.fuel.totalLbs).toBe(470); // trip + alternate + 45 min
  });

  it("always requires an alternate at a destination without an instrument approach", async () => {
    const data = await ok({
      ...ifr,
      destinationForecast: { ceilingFt: 5000, visibilitySm: 10, hasInstrumentApproach: false },
      alternateIcao: "llha",
    });
    expect(data.alternateRequiredReason).toBe(
      "the destination has no standard instrument approach",
    );
    expect(data.checks[0]?.details).toContain("LLHA");
  });

  it("uses the alternate's own approach for the 600-2 / 800-2 minimums", async () => {
    const base = {
      ...ifr,
      destinationForecast: { ceilingFt: 1000, visibilitySm: 2 },
      alternateIcao: "LLHA",
    };
    const precision = await ok({
      ...base,
      alternateForecast: { ceilingFt: 700, visibilitySm: 3, hasPrecisionApproach: true },
    });
    expect(precision.checks[1]?.status).toBe("pass");
    const nonPrecision = await ok({
      ...base,
      alternateForecast: { ceilingFt: 700, visibilitySm: 3 },
    });
    expect(nonPrecision.checks[1]?.status).toBe("warning");
    expect(nonPrecision.warnings[0]).toContain("below the standard alternate minimums");
  });

  it("applies 30 minutes VFR by day and 45 at night", async () => {
    const vfr = { flightRules: "VFR", fuelOnboardLbs: 100, tripFuelLbs: 60, cruiseFuelFlowPph: 60 };
    const day = await ok(vfr);
    expect(day.fuel.reserveLbs).toBe(30);
    expect(day.checks[0]?.status).toBe("not_applicable");
    expect(day.checks.at(-1)?.regulation).toBe("91.151");
    expect(day.isCompliant).toBe(true);
    const night = await ok({ ...vfr, isNight: true });
    expect(night.fuel.reserveLbs).toBe(45);
    expect(night.isFuelCompliant).toBe(false);
    expect(night.fuelDeficitLbs).toBe(5);
  });

  it("cites the Part 135 and 121 rules", async () => {
    expect((await ok({ ...ifr, operationType: "part135" })).checks.at(-1)?.regulation).toBe(
      "135.223",
    );
    const airline = await ok({ ...ifr, operationType: "part121" });
    expect(airline.checks.at(-1)?.regulation).toBe("121.639");
    expect(airline.recommendations.join(" ")).toContain("OpSpecs");
    expect(airline.checks[0]?.regulation).toBe("121.619(a)");
  });

  it("does not pass a Part 135 alternate on the 1-2-3 rule alone (135.223(b) is stricter)", async () => {
    const charter = await ok({ ...ifr, operationType: "part135" });
    expect(charter.isAlternateRequired).toBe(false);
    expect(charter.checks[0]).toMatchObject({ regulation: "135.223", status: "warning" });
    expect(charter.warnings.join(" ")).toContain("1500 ft above the lowest circling MDA");
    expect(charter.isCompliant).toBe(true); // a warning, not a failure
  });

  it("says when the alternate fuel given is not in the required total", async () => {
    const vfr = { ...ifr, flightRules: "VFR" }; // 300 trip + 60 reserve, 80 for the alternate
    const covered = await ok(vfr);
    expect(covered.fuel.alternateLbs).toBe(0);
    expect(covered.fuel.totalLbs).toBe(360);
    expect(covered.notes.join(" ")).toContain("alternateFuelLbs (80 lbs) is not in the required");
    expect(covered.notes.join(" ")).toContain("needs 440 lbs; the fuel on board covers that too");
    expect(covered.warnings).toEqual([]);

    const short = await ok({ ...vfr, fuelOnboardLbs: 400 });
    expect(short.isCompliant).toBe(true); // legal: 91.151 asks for no alternate fuel
    expect(short.warnings.join(" ")).toContain("the fuel on board is 40 lbs short of that");
    expect(short.notes).toEqual([]);
  });

  it("says the same on an IFR flight that needs no alternate, and nothing when it is counted", async () => {
    expect((await ok(ifr)).notes.join(" ")).toContain("alternateFuelLbs (80 lbs)");
    expect((await ok({ ...ifr, alternateFuelLbs: 0 })).notes).toEqual([]);
    const required = await ok({ ...ifr, destinationForecast: { ceilingFt: 900, visibilitySm: 2 } });
    expect(required.fuel.alternateLbs).toBe(80);
    expect([...required.notes, ...required.warnings].join(" ")).not.toContain("alternateFuelLbs");
  });

  it("rejects lowercase flight rules and negative fuel", async () => {
    const result = await checkFlightComplianceTool.execute({
      ...ifr,
      flightRules: "ifr",
      tripFuelLbs: -1,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("flightRules");
    expect(result.error).toContain("tripFuelLbs");
  });
});

describe("check_flight_compliance long-haul fuel policies", () => {
  const longHaul = {
    flightRules: "IFR",
    destinationForecast: { ceilingFt: 1000, visibilitySm: 2 },
    alternateIcao: "KEWR",
    fuelOnboardLbs: 190000,
    tripFuelLbs: 150000,
    alternateFuelLbs: 12000,
    cruiseFuelFlowPph: 21000,
    holdingFuelFlowPph: 18000,
  };

  it("part121_flag: 10 % of the en-route time at cruise flow and 30 minutes holding (121.645(b))", async () => {
    const data = await ok({ ...longHaul, operationType: "part121_flag", enRouteTimeMin: 420 });
    expect(data.fuel.contingencyLbs).toBe(14700); // 42 min at 21,000 pph
    expect(data.fuel.reserveLbs).toBe(9000); // 30 min at 18,000 pph
    expect(data.fuel.totalLbs).toBe(185700);
    expect(data.isFuelCompliant).toBe(true);
    expect(data.checks.find((check) => check.regulation === "121.645(b)")?.details).toContain(
      "30-minute holding reserve",
    );
    expect(data.notes.join(" ")).toContain("121.645(c)");
  });

  it("part121_flag needs enRouteTimeMin", async () => {
    const result = await checkFlightComplianceTool.execute({
      ...longHaul,
      operationType: "part121_flag",
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("enRouteTimeMin");
  });

  it("icao: taxi, 5 % contingency (at least 5 min holding), alternate and 30 min final reserve", async () => {
    const data = await ok({ ...longHaul, operationType: "icao", taxiFuelLbs: 1000 });
    expect(data.fuel.contingencyLbs).toBe(7500);
    expect(data.fuel.totalLbs).toBe(1000 + 150000 + 7500 + 12000 + 9000);
    expect(data.checks.at(-1)?.regulation).toContain("CAT.OP.MPA.181");
    const short = await ok({ ...longHaul, operationType: "icao", tripFuelLbs: 10000 });
    expect(short.fuel.contingencyLbs).toBe(1500); // 5 min at 18,000 pph beats 5 % of 10,000
    const reduced = await ok({ ...longHaul, operationType: "icao", contingencyPercent: 3 });
    expect(reduced.fuel.contingencyLbs).toBe(4500);
  });

  it("asks for the holding fuel flow when it falls back to the cruise flow", async () => {
    const { holdingFuelFlowPph: _unused, ...withoutHolding } = longHaul;
    const data = await ok({ ...withoutHolding, operationType: "icao" });
    expect(data.fuel.reserveLbs).toBe(10500); // 30 min at the 21,000 pph cruise flow
    expect(data.notes.join(" ")).toContain("give holdingFuelFlowPph");
  });

  it("warns that the 1-2-3 rule is not the whole alternate rule for flag and ICAO operations", async () => {
    const clear = { ...longHaul, destinationForecast: { ceilingFt: 5000, visibilitySm: 10 } };
    const flag = await ok({ ...clear, operationType: "part121_flag", enRouteTimeMin: 420 });
    expect(flag.warnings.join(" ")).toContain("at most 6 hours");
    const icao = await ok({ ...clear, operationType: "icao" });
    expect(icao.warnings.join(" ")).toContain("planning minima");
  });
});
