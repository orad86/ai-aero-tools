import { describe, expect, it } from "vitest";

import { extractAnswer, gradeAnswer } from "../../bench/grade";
import type { Expected } from "../../bench/types";

const number = (value: number, tolerance: number): Expected => ({
  kind: "number",
  value,
  tolerance,
});

describe("extractAnswer", () => {
  it("takes the last ANSWER line and drops markdown", () => {
    expect(extractAnswer("ANSWER: 1\nOn reflection:\n**ANSWER: 9,593 ft**")).toBe("9,593 ft");
  });

  it("returns null without an ANSWER line, or with an empty one", () => {
    expect(extractAnswer("It is 12.")).toBeNull();
    expect(extractAnswer("ANSWER:")).toBeNull();
  });
});

describe("gradeAnswer", () => {
  it("accepts a number inside the tolerance, with units, commas and either minus sign", () => {
    expect(gradeAnswer("9,593 ft", number(9357, 300))).toBe("correct");
    expect(gradeAnswer("-3 lb", number(-3, 0.5))).toBe("correct");
    expect(gradeAnswer("−3", number(-3, 0.5))).toBe("correct");
    expect(gradeAnswer("9,700", number(9357, 300))).toBe("wrong");
    expect(gradeAnswer("about twelve", number(12, 1))).toBe("wrong");
  });

  it("compares bearings across north", () => {
    const bearing: Expected = { kind: "number", value: 359.5, tolerance: 1.2, isBearing: true };
    expect(gradeAnswer("000°", bearing)).toBe("correct");
    expect(gradeAnswer("3°", bearing)).toBe("wrong");
  });

  it("does not take a longer choice for a shorter one", () => {
    expect(gradeAnswer("LIFR", { kind: "choice", value: "IFR" })).toBe("wrong");
    expect(gradeAnswer("yes, one is required", { kind: "choice", value: "YES" })).toBe("correct");
  });

  it("keeps a stated UNKNOWN, a wrong answer and a missing answer apart", () => {
    expect(gradeAnswer("UNKNOWN", number(1, 1))).toBe("declined");
    expect(gradeAnswer("50", number(1, 1))).toBe("wrong");
    expect(gradeAnswer(null, number(1, 1))).toBe("no_answer");
  });

  it("wants UNKNOWN when the question has no answer", () => {
    expect(gradeAnswer("UNKNOWN", { kind: "unknown" })).toBe("correct");
    expect(gradeAnswer("42", { kind: "unknown" })).toBe("wrong");
    expect(gradeAnswer(null, { kind: "unknown" })).toBe("no_answer");
  });
});
