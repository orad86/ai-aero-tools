// generate_general_declaration: ICAO Annex 9, Appendix 1, checked against the direction of flight.

import { describe, expect, it } from "vitest";

import { generateGeneralDeclarationTool } from "../../../src/tools/documents";

const EXAMPLE = generateGeneralDeclarationTool.meta.example as Record<string, any>;
const SCRIPT = "<script>alert(1)</script>";

async function declare(changes: Record<string, unknown>) {
  return generateGeneralDeclarationTool.execute({ ...EXAMPLE, ...changes });
}

async function declared(changes: Record<string, unknown> = {}) {
  const result = await declare(changes);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

async function errorOf(changes: Record<string, unknown>): Promise<string> {
  const result = await declare(changes);
  expect(result.success).toBe(false);
  return result.success ? "" : result.error;
}

describe("generate_general_declaration", () => {
  it("declares its example and estimates the arrival time with a note", async () => {
    const data = await declared();
    expect(data.flightDate).toBe("2026-12-10");
    expect(data.flightNumber).toBe("4XCGB");
    expect(data.route).toEqual({
      departureIcao: "LLHA",
      destinationIcao: "LCPH",
      placesInRoute: [],
      offBlockTimeUtc: "2026-12-10T08:00:00Z",
      arrivalTimeUtc: "2026-12-10T09:50:00.000Z",
      isArrivalTimeEstimated: true,
    });
    expect(data.notes.join(" ")).toContain("taxi time not included");
    expect(data.notes.join(" ")).toContain("Registration taken from aircraftId");
    expect(data.formattedHtml).toContain("GENERAL DECLARATION (OUTWARD)");
    expect(data.formattedHtml).toContain("Arrival (estimated)");
  });

  it("uses a given arrival time, registration and flight number as they are", async () => {
    const data = await declared({
      flight: { ...EXAMPLE.flight, registration: "4X-CGB" },
      flightNumber: "ac101",
      arrivalTimeUtc: "2026-12-10T10:05:00Z",
    });
    expect(data.route.arrivalTimeUtc).toBe("2026-12-10T10:05:00.000Z");
    expect(data.route.isArrivalTimeEstimated).toBe(false);
    expect(data.aircraft.registration).toBe("4X-CGB");
    expect(data.flightNumber).toBe("AC101");
    expect(data.notes).toEqual([]);
  });

  it("notes a given arrival time that is not after the off-block time", async () => {
    const data = await declared({ arrivalTimeUtc: "2026-12-10T07:30:00Z" });
    expect(data.notes[0]).toContain("not after the off-block time");
  });

  it("says so when no arrival time can be worked out", async () => {
    const { totalEetMin: _eet, ...flight } = EXAMPLE.flight;
    const data = await declared({ flight });
    expect(data.route.arrivalTimeUtc).toBeNull();
    expect(data.notes[0]).toContain("No arrival time");
  });

  it("needs exactly one PIC", async () => {
    const crew = [{ ...EXAMPLE.crew[0], position: "SIC" }];
    expect(await errorOf({ crew })).toContain("exactly one PIC; found 0");
    expect(await errorOf({ crew: [EXAMPLE.crew[0], EXAMPLE.crew[0]] })).toContain("found 2");
  });

  it("checks the passenger counts against the direction", async () => {
    const passengers = {
      totalOnBoard: 3,
      embarkingHere: 1,
      throughOnSameFlight: 1,
      disembarkingHere: 0,
    };
    expect(await errorOf({ passengers })).toContain("outward: embarkingHere + throughOnSameFlight");
    const inward = {
      totalOnBoard: 2,
      embarkingHere: 0,
      throughOnSameFlight: 0,
      disembarkingHere: 2,
    };
    expect((await declared({ direction: "inward", passengers: inward })).passengers).toEqual(
      inward,
    );
  });

  it("checks the manifest length, illness details and disinsection", async () => {
    const manifest = [
      { name: "A", nationality: "ISR" },
      { name: "B", nationality: "ISR" },
    ];
    expect(await errorOf({ passengerManifest: manifest })).toContain("length must equal");
    expect(await errorOf({ health: { hasIllnessOnBoard: true } })).toContain("illnessDetails");
    expect(
      await errorOf({ health: { hasIllnessOnBoard: false, disinsection: { isPerformed: true } } }),
    ).toContain("date and method");
  });

  it("needs a date that agrees with the flight's", async () => {
    const { flightDate: _date, ...flight } = EXAMPLE.flight;
    expect(await errorOf({ flight })).toContain("give flightDate or flight.flightDate");
    expect(await errorOf({ flightDate: "2026-12-11" })).toContain("differs from flight.flightDate");
    expect((await declared({ flight, flightDate: "2026-12-11" })).flightDate).toBe("2026-12-11");
  });

  it("notes a pilot-in-command missing from the crew and an empty passenger flight", async () => {
    const data = await declared({
      flight: { ...EXAMPLE.flight, flightType: "N", supplementary: { pilotInCommand: "R. Levi" } },
      passengers: {
        totalOnBoard: 0,
        embarkingHere: 0,
        throughOnSameFlight: 0,
        disembarkingHere: 0,
      },
    });
    expect(data.notes.join(" ")).toContain('"R. Levi") matches no crew surname');
    expect(data.notes.join(" ")).toContain("cargo or positioning flight");
  });

  it("escapes every caller text in the form", async () => {
    const data = await declared({
      operator: { name: SCRIPT, address: `1 Road ${SCRIPT}` },
      crew: [{ ...EXAMPLE.crew[0], surname: SCRIPT }],
      cargo: { nature: SCRIPT },
      remarks: SCRIPT,
      authorizedAgentName: SCRIPT,
    });
    expect(data.formattedHtml).not.toContain("<script>");
    expect(data.formattedHtml).toContain("&lt;script&gt;");
  });
});
