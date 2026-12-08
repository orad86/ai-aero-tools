// generate_flight_plan: the ICAO FPL message (Doc 4444, Appendix 3), Field 18 and the form.

import { describe, expect, it } from "vitest";

import { EXAMPLE_FLIGHT, generateFlightPlanTool } from "../../../src/tools/documents";
import { composeField18, parseField18 } from "../../../src/tools/documents/shared/field18";

const SCRIPT = "<script>alert(1)</script>";

async function plan(flight: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const result = await generateFlightPlanTool.execute({ flight, ...extra });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("generate_flight_plan", () => {
  it("builds the FPL message of its example, one field per line", async () => {
    const data = await plan(EXAMPLE_FLIGHT);
    expect(data.icaoMessage).toBe(
      [
        "(FPL-4XCGB-VG",
        "-C172/L-SDFGY/S",
        "-LLHZ0800",
        "-N0110A035 DCT",
        "-LLHA0035 LLHZ",
        "-DOF/261210)",
      ].join("\n"),
    );
    expect(data.missingFields).toEqual([]);
    expect(data.formattedHtml).toContain("FLIGHT PLAN");
  });

  it("writes Mach, a formation count, both alternates and an IFR route", async () => {
    const data = await plan({
      ...EXAMPLE_FLIGHT,
      aircraftId: "ELY001",
      flightRules: "I",
      flightType: "S",
      aircraftType: "B738",
      wakeTurbulence: "M",
      numberOfAircraft: 2,
      cruiseTasKt: undefined,
      cruiseMach: 0.78,
      cruiseLevel: "F370",
      routeString: "dct bgn ul53 binki dct",
      alternateIcao: "LGTS",
      secondAlternateIcao: "LCPH",
    });
    expect(data.icaoMessage).toContain("(FPL-ELY001-IS\n-2B738/M-");
    expect(data.icaoMessage).toContain("-M078F370 DCT BGN UL53 BINKI DCT");
    expect(data.icaoMessage).toContain("-LLHA0035 LGTS LCPH");
  });

  it("gives no message, and says what is missing, when mandatory fields are left out", async () => {
    const {
      equipment: _e,
      offBlockTime: _t,
      cruiseTasKt: _s,
      totalEetMin: _m,
      ...partial
    } = EXAMPLE_FLIGHT;
    const data = await plan(partial);
    expect(data.icaoMessage).toBeNull();
    expect(data.missingFields).toEqual([
      "equipment (Field 10a)",
      "offBlockTime (Field 13)",
      "cruiseTasKt or cruiseMach (Field 15)",
      "totalEetMin (Field 16)",
    ]);
    expect(data.notes[0]).toContain("No ICAO message until these are given");
    expect(data.formattedHtml).toContain("FLIGHT PLAN");
  });

  it("adds DOF/ and REG/ to Field 18 in ICAO order", async () => {
    const data = await plan({
      ...EXAMPLE_FLIGHT,
      registration: "4X-CGC",
      otherInformation: "RMK/TRAINING PBN/B2 OPR/AERO CLUB",
    });
    expect(data.otherInformation).toBe("PBN/B2 DOF/261210 REG/4XCGC OPR/AERO CLUB RMK/TRAINING");
  });

  it("leaves REG/ out when the registration is the aircraft identification", async () => {
    const data = await plan({ ...EXAMPLE_FLIGHT, registration: "4X-CGB", flightDate: undefined });
    expect(data.otherInformation).toBe("0");
    expect(data.icaoMessage).toMatch(/-0\)$/);
  });

  it("rejects invalid input with every problem and an example", async () => {
    const result = await generateFlightPlanTool.execute({
      flight: { ...EXAMPLE_FLIGHT, aircraftId: "4X-CGB", cruiseLevel: "FL85", cruiseMach: 0.2 },
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("no hyphen");
    expect(result.error).toContain("F350, A045");
    expect(result.error).toContain("not both");
    expect(result.error).toContain("Example:");
  });

  it("requires the Field 18 indicator a ZZZZ needs", async () => {
    const result = await generateFlightPlanTool.execute({
      flight: { ...EXAMPLE_FLIGHT, departureIcao: "ZZZZ" },
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("departureIcao ZZZZ needs DEP/");
    const fixed = await plan({
      ...EXAMPLE_FLIGHT,
      departureIcao: "ZZZZ",
      otherInformation: "DEP/3210N03449E",
    });
    expect(fixed.icaoMessage).toContain("-ZZZZ0800");
    expect(fixed.otherInformation).toBe("DEP/3210N03449E DOF/261210");
  });

  it("refuses hyphens and brackets in Field 18, which would break the message", async () => {
    const result = await generateFlightPlanTool.execute({
      flight: { ...EXAMPLE_FLIGHT, otherInformation: "RMK/A-B (TEST)" },
    });
    expect(result.success).toBe(false);
  });

  it("lays the form out like the paper form: Field 9 split, Field 19 check boxes, filing blocks", async () => {
    const flight = {
      ...EXAMPLE_FLIGHT,
      supplementary: {
        ...EXAMPLE_FLIGHT.supplementary,
        remarks: SCRIPT,
        aircraftColorAndMarkings: "WHITE <b>RED</b>",
        emergencyRadios: ["VHF", "ELT"],
        dinghies: { count: 1, capacity: 4, isCovered: true, color: "ORANGE" },
      },
    };
    const withSupplementary = await plan(flight);
    expect(withSupplementary.formattedHtml).not.toContain("<script>");
    expect(withSupplementary.formattedHtml).toContain("&lt;script&gt;");
    const html = withSupplementary.formattedHtml;
    expect(html).toContain('<span class="checkbox checked"></span>ELT');
    expect(html).toContain('<span class="checkbox"></span>UHF');
    expect(html).toContain(
      'NUMBER 1 CAPACITY 4 <span class="checkbox checked"></span>COVER COLOUR ORANGE',
    );
    expect(html).toContain("E/ 0430");
    expect(html).toContain("A/ WHITE &lt;b&gt;RED&lt;/b&gt;");
    for (const label of [
      "Priority",
      "Addressee(s)",
      "Originator",
      "Type of aircraft",
      "Wake turbulence cat.",
      "Filed by",
      "Accepted by",
    ])
      expect(html).toContain(`<div class="label">${label}</div>`);
    expect(html).toContain("← SPEED / LEVEL CHANGES");
    const without = await plan(flight, { includeSupplementary: false });
    expect(without.formattedHtml).not.toContain("SUPPLEMENTARY INFORMATION");
  });
});

describe("Field 18", () => {
  it("splits on known indicators only, so remarks keep their slashes", () => {
    expect(parseField18("PBN/B2 RMK/CALL ABC/123")).toEqual([
      { indicator: "PBN", text: "B2" },
      { indicator: "RMK", text: "CALL ABC/123" },
    ]);
  });

  it("does not repeat a DOF/ the caller gave", () => {
    expect(
      composeField18({
        aircraftId: "4XCGB",
        flightDate: "2026-12-10",
        otherInformation: "DOF/261211",
      }),
    ).toBe("DOF/261211");
  });
});
