import { describe, expect, it } from "vitest";

import { CASES } from "../../bench/cases";
import { checkCase } from "../../bench/check";
import * as ref from "../../bench/reference";
import { gradeAnswer } from "../../bench/grade";

const fixed = CASES.filter((c) => typeof c.expected !== "function");

describe("benchmark questions", () => {
  it("have unique ids and a source", () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    expect(CASES.filter((c) => !c.source)).toEqual([]);
  });

  it.each(fixed.map((c) => [c.id, c] as const))(
    "%s: the tools agree with the key",
    async (_, c) => {
      const { status, detail } = await checkCase(c);
      expect(status, detail).toBe(
        c.knownIssue ? "known_issue" : c.toolCheck ? "agrees" : "no_tool_check",
      );
    },
  );

  it("cannot be passed by one constant answer", () => {
    for (const constant of ["UNKNOWN", "0", "YES", "NO"]) {
      const correct = fixed.filter(
        (c) => typeof c.expected !== "function" && gradeAnswer(constant, c.expected) === "correct",
      );
      expect(correct.length / fixed.length, constant).toBeLessThan(0.2);
    }
  });
});

// Published values, so that the answer key is itself checked against something else.
describe("reference formulas", () => {
  it("match the 1976 standard atmosphere tables", () => {
    expect(ref.pressureRatio(18_000)).toBeCloseTo(0.4994, 3);
    expect(ref.pressureRatio(31_000)).toBeCloseTo(0.2837, 3);
    expect(ref.densityAltitudeFt(10_000, -4.812)).toBeCloseTo(10_000, -1);
  });

  it("give the speed of sound at sea level and equal CAS and TAS there", () => {
    expect(ref.speedOfSoundKt(15)).toBeCloseTo(661.5, 1);
    expect(ref.trueAirspeedKt(250, 0, 15)).toBeCloseTo(250, 3);
  });

  it("put one minute of latitude at one nautical mile", () => {
    expect(ref.distanceNm([0, 0], [1, 0])).toBeCloseTo(60, 0);
  });
});
