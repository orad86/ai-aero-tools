// Every expected figure is a cell of 14 CFR Part 117 as eCFR publishes it (Tables A, B, C;
// 117.11, 117.13, 117.17, 117.23, 117.25), read 2026-12-13.

import { describe, expect, it } from "vitest";

import { calculateFlightDutyPeriodTool } from "../../../src/tools/flight-planning";
import {
  calculateFlightDutyPeriod,
  type FlightDutyPeriodResult,
} from "../../../src/tools/flight-planning/calculate-flight-duty-period/logic";
import { calculateFlightDutyPeriodInput } from "../../../src/tools/flight-planning/calculate-flight-duty-period/schema";

const fdp = (input: Record<string, unknown>): FlightDutyPeriodResult =>
  calculateFlightDutyPeriod(calculateFlightDutyPeriodInput.parse(input));

const statusOf = (result: FlightDutyPeriodResult, citation: string) =>
  result.checks.find((check) => check.citation === citation)?.status;

describe("calculate_flight_duty_period: limits", () => {
  it.each([
    ["07:30", 1, 14, 9], // Table B 0700-1159 col 1; Table A 0500-1959
    ["05:15", 9, 10.5, 9], // 0500-0559, 7+ segments
    ["12:00", 5, 12.5, 9], // 1200-1259, 5 segments
    ["17:00", 3, 11, 9], // 1700-2159, 3 segments
    ["23:59", 4, 9, 8], // 2300-2359, 4 segments; Table A 2000-2359
    ["04:59", 1, 10, 8], // 0400-0459; Table A 0000-0459
    ["00:00", 7, 9, 8], // 0000-0359
  ])(
    "unaugmented, report %s, %i segments: FDP %s h, flight time %s h",
    (report, segments, maxFdp, maxFlight) => {
      const result = fdp({ reportTimeLocal: report, flightSegments: segments });
      expect(result.maxFdpHr).toBe(maxFdp);
      expect(result.maxFlightTimeHr).toBe(maxFlight);
      expect(result.fdpCitation).toBe("117.13(a), Table B");
      expect(result.isAugmented).toBe(false);
    },
  );

  it.each([
    ["07:00", 4, 1, 19, 17], // Table C 0700-1259, class 1, 4 pilots; 117.11(a)(3)
    ["02:00", 3, 3, 13, 13], // 0000-0559, class 3, 3 pilots; 117.11(a)(2)
    ["06:30", 4, 2, 16.5, 17], // 0600-0659, class 2, 4 pilots
    ["13:00", 3, 1, 16, 13], // 1300-1659, class 1, 3 pilots
    ["22:00", 4, 3, 13.5, 17], // 1700-2359, class 3, 4 pilots
  ])(
    "augmented, report %s, %i pilots, class %i: FDP %s h, flight time %s h",
    (report, pilots, facility, maxFdp, maxFlight) => {
      const result = fdp({
        reportTimeLocal: report,
        flightSegments: 1,
        pilots,
        restFacilityClass: facility,
      });
      expect(result.maxFdpHr).toBe(maxFdp);
      expect(result.maxFlightTimeHr).toBe(maxFlight);
      expect(result.fdpCitation).toBe("117.17(a), Table C");
    },
  );

  it("takes 30 minutes off when not acclimated (117.13(b), 117.17(b))", () => {
    expect(fdp({ reportTimeLocal: "0730", flightSegments: 1, isAcclimated: false })).toMatchObject({
      maxFdpHr: 13.5,
      fdpCitation: "117.13(a)-(b), Table B",
    });
    const augmented = fdp({
      reportTimeLocal: "07:30",
      flightSegments: 1,
      pilots: 4,
      restFacilityClass: 1,
      isAcclimated: false,
    });
    expect(augmented.maxFdpHr).toBe(18.5);
    expect(augmented.notes.join(" ")).toContain("Not acclimated");
  });
});

describe("calculate_flight_duty_period: checks", () => {
  it("passes a B744 augmented crew within every limit", () => {
    const result = fdp({
      reportTimeLocal: "09:00",
      flightSegments: 1,
      pilots: 3,
      restFacilityClass: 1,
      plannedFlightTimeHr: 12.5,
      plannedFdpHr: 14,
      history: {
        flightTimeLast672HoursHr: 60,
        flightTimeLast365DaysHr: 700,
        fdpLast168HoursHr: 30,
        fdpLast672HoursHr: 120,
        restBeforeFdpHr: 24,
        longestRestLast168HoursHr: 48,
      },
    });
    expect(result.isWithinLimits).toBe(true);
    expect(result.missingData).toEqual([]);
    expect(result.notes.join(" ")).toContain("117.17(c)");
  });

  it("fails flight time over Table A and FDP over Table B", () => {
    const result = fdp({
      reportTimeLocal: "22:00",
      flightSegments: 2,
      plannedFlightTimeHr: 8.5,
      plannedFdpHr: 11.5,
    });
    expect(statusOf(result, "117.11(a)(1), Table A")).toBe("fail");
    expect(statusOf(result, "117.13(a), Table B")).toBe("fail");
    expect(result.isWithinLimits).toBe(false);
    expect(result.explanation).toContain("Exceeded: 117.11(a)(1), Table A, 117.13(a), Table B");
  });

  it("fails an augmented FDP of more than 3 segments (117.17(d))", () => {
    const result = fdp({
      reportTimeLocal: "08:00",
      flightSegments: 4,
      pilots: 3,
      restFacilityClass: 2,
    });
    expect(result.checks.find((check) => check.citation === "117.17(d)")).toMatchObject({
      limit: 3,
      value: 4,
      unit: "segments",
      status: "fail",
    });
  });

  it("adds this FDP to the cumulative totals (117.23)", () => {
    const result = fdp({
      reportTimeLocal: "08:00",
      flightSegments: 1,
      plannedFlightTimeHr: 8,
      plannedFdpHr: 10,
      history: { flightTimeLast672HoursHr: 95, fdpLast168HoursHr: 50, fdpLast672HoursHr: 180 },
    });
    expect(result.checks.find((check) => check.citation === "117.23(b)(1)")).toMatchObject({
      limit: 100,
      value: 103,
      status: "fail",
    });
    expect(statusOf(result, "117.23(c)(1)")).toBe("pass"); // 60 is the limit, not exceeded
    expect(statusOf(result, "117.23(c)(2)")).toBe("pass");
    expect(statusOf(result, "117.23(b)(2)")).toBe("not_checked");
  });

  it("fails rest shorter than 10 hours before the FDP or 30 in 168 (117.25)", () => {
    const result = fdp({
      reportTimeLocal: "08:00",
      flightSegments: 1,
      history: { restBeforeFdpHr: 9, longestRestLast168HoursHr: 30 },
    });
    expect(statusOf(result, "117.25(e)")).toBe("fail");
    expect(statusOf(result, "117.25(b)")).toBe("pass");
  });

  it("names every figure not given and gives no verdict without them", () => {
    const result = fdp({ reportTimeLocal: "08:00", flightSegments: 1 });
    expect(result.isWithinLimits).toBeNull();
    expect(result.missingData).toHaveLength(8);
    expect(result.missingData[0]).toContain("plannedFlightTimeHr");
    expect(result.notes.join(" ")).toContain("117.19");
  });
});

describe("calculate_flight_duty_period: tool", () => {
  it("asks for the rest facility class of an augmented crew", async () => {
    const result = await calculateFlightDutyPeriodTool.execute({
      reportTimeLocal: "08:00",
      flightSegments: 1,
      pilots: 3,
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("restFacilityClass");
  });

  it("refuses a time that is not HH:MM", async () => {
    const result = await calculateFlightDutyPeriodTool.execute({
      reportTimeLocal: "25:00",
      flightSegments: 1,
    });
    expect(result.success).toBe(false);
  });
});
