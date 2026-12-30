import { describe, expect, it } from "vitest";

import { isScheduleActive } from "../../src/utils/notam/notam-schedule";

// 2026-12-28 is a Monday.
const period = (from: string, to: string) => ({
  fromMs: Date.parse(`2026-12-${from}:00Z`),
  toMs: Date.parse(`2026-12-${to}:00Z`),
});
const MONDAY_NOON = period("28T11:00", "28T13:00");
const SATURDAY_NOON = period("26T11:00", "26T13:00");

describe("isScheduleActive", () => {
  it.each([
    ["0530-1600", MONDAY_NOON, true],
    ["1400-1600", MONDAY_NOON, false],
    ["DLY 1100-2000", MONDAY_NOON, true],
    ["1020-1050 1515-1615", MONDAY_NOON, false],
    ["H24", MONDAY_NOON, true],
    ["MON-FRI 0400-1400", MONDAY_NOON, true],
    ["MON-FRI 0400-1400", SATURDAY_NOON, false],
    ["MON-FRI 0900-1000 1200-1330", MONDAY_NOON, true],
    ["0400-1400 EXC SAT SUN", SATURDAY_NOON, false],
    ["0400-1400 EXC SAT SUN", MONDAY_NOON, true],
    ["0600-1400 EXC MON-FRI", SATURDAY_NOON, true],
    ["SAT-MON 0600-1400", MONDAY_NOON, true],
    ["MON WED FRI 0300-0530 0915-1115, TUE THU 0300-0530", MONDAY_NOON, true],
    ["TUE THU 0300-0530, WED 1000-1200", MONDAY_NOON, false],
  ])("%s", (schedule, when, expected) => {
    expect(isScheduleActive(schedule, when)).toBe(expected);
  });

  it("carries hours past midnight into the next day", () => {
    expect(isScheduleActive("DAILY 1900-0300", period("28T02:00", "28T02:30"))).toBe(true);
    // Friday night's hours run into Saturday; Sunday night has none.
    expect(isScheduleActive("MON-FRI 1900-0300", period("26T02:00", "26T02:30"))).toBe(true);
    expect(isScheduleActive("MON-FRI 1900-0300", period("28T02:00", "28T02:30"))).toBe(false);
  });

  it("counts the exact start and end minute as active", () => {
    expect(isScheduleActive("0900-1100", MONDAY_NOON)).toBe(true);
    expect(isScheduleActive("1300-1500", MONDAY_NOON)).toBe(true);
  });

  it.each([
    "SR-SS",
    "DAILY 0500-SS",
    "SR MINUS30-SS",
    "0200-0800, 1100-SS",
    "OCT 05-OCT 30 0400-1930 EXC SAT SUN, NOV 02-JAN 01 0500-1930",
    "14-18 0630-0900 1000-1400",
    "0400-1400 EXC HOL",
    "MON-FRI 0400-1400, 1500-1600",
    "2500-2600",
    "",
  ])("can't tell for %j", (schedule) => {
    expect(isScheduleActive(schedule, MONDAY_NOON)).toBeNull();
  });
});
