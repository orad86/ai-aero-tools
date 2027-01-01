import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildScoreboard,
  exitCodeFor,
  EXIT_UNMEASURED,
  FIGURE_IDS,
  run,
  type Scoreboard,
} from "../../bench/scoreboard";
import { BUILT_IN_PROFILES } from "../../src/index";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "aero-scoreboard-"));
  vi.spyOn(console, "log").mockReturnValue();
});
afterEach(() => {
  rmSync(dir, { recursive: true });
  vi.restoreAllMocks();
});

const pairsFile = (pairs: unknown): string => {
  const path = join(dir, "pairs.json");
  writeFileSync(path, JSON.stringify(pairs));
  return path;
};
const noPairsFile = (): string => join(dir, "absent.json");

describe("scoreboard", () => {
  it("measures the route figures over a list of pairs, and the weight and balance profiles", async () => {
    // One pair with an airway route near the direct distance, one with a long airway route, and
    // one across the North Atlantic, where no airway joins the two sides.
    const { figures } = await buildScoreboard({
      pairsFile: pairsFile([
        { from: "LGAV", to: "LGTS" },
        { from: "FAOR", to: "HKJK" },
        { from: "KJFK", to: "EGLL" },
      ]),
    });

    expect(figures.routePairsTested).toMatchObject({ value: 3, note: null });
    expect(figures.routePairsWithoutAirwayRoute.value).toBe(1);
    expect(figures.routePairsOver25PercentLonger.value).toBe(1);

    // A profile with two names (C172 and C172S) is counted once.
    const verified = figures.weightBalanceVerifiedProfiles;
    const typical = figures.weightBalanceTypicalProfiles;
    expect((verified.value ?? 0) + (typical.value ?? 0)).toBe(
      new Set(Object.values(BUILT_IN_PROFILES)).size,
    );
    expect(verified.note).toContain("C152");
    expect(verified.note?.split(", ")).toHaveLength(verified.value ?? 0);
  });

  it("names a source for every figure and stamps the time from the clock", async () => {
    const before = Date.now();
    const scoreboard = await buildScoreboard({ pairsFile: noPairsFile() });
    const generated = Date.parse(scoreboard.generatedAtUtc);
    expect(generated).toBeGreaterThanOrEqual(before);
    expect(generated).toBeLessThanOrEqual(Date.now());

    expect(Object.keys(scoreboard.figures)).toEqual([...FIGURE_IDS]);
    for (const figure of Object.values(scoreboard.figures)) {
      expect(figure.source).not.toBe("");
      expect(figure.meaning).not.toBe("");
    }

    const fixed = await buildScoreboard({
      now: new Date("2027-01-01T12:00:00Z"),
      pairsFile: noPairsFile(),
    });
    expect(fixed.generatedAtUtc).toBe("2027-01-01T12:00:00.000Z");
  });

  it("gives null with a note for a figure it cannot measure", async () => {
    const scoreboard = await buildScoreboard({ pairsFile: noPairsFile() });
    const { figures } = scoreboard;
    for (const id of [
      "routePairsTested",
      "routePairsWithoutAirwayRoute",
      "routePairsOver25PercentLonger",
    ] as const) {
      expect(figures[id].value, id).toBeNull();
      expect(figures[id].note, id).toContain("does not exist");
    }
    expect(figures.airportsMissing.value).toBeNull();
    expect(figures.airportsMissing.note).toContain("Not measured");
    expect(figures.weightBalanceVerifiedProfiles.value).not.toBeNull();
    expect(exitCodeFor(scoreboard)).toBe(EXIT_UNMEASURED);
  });

  it("does not count a list it could not route in full", async () => {
    const unknownAirport = await buildScoreboard({
      pairsFile: pairsFile([
        { from: "LGAV", to: "LGTS" },
        { from: "LGAV", to: "QQQQ" },
      ]),
    });
    expect(unknownAirport.figures.routePairsTested.value).toBeNull();
    expect(unknownAirport.figures.routePairsTested.note).toContain("LGAV to QQQQ");

    const notPairs = await buildScoreboard({ pairsFile: pairsFile([["LGAV", "LGTS"]]) });
    expect(notPairs.figures.routePairsTested.value).toBeNull();
    expect(notPairs.figures.routePairsTested.note).toContain("Expected a JSON array of pairs");
  });

  it("exits 0 only when every figure was measured", async () => {
    const scoreboard = await buildScoreboard({ pairsFile: noPairsFile() });
    const measured: Scoreboard = {
      ...scoreboard,
      figures: Object.fromEntries(
        Object.entries(scoreboard.figures).map(([id, figure]) => [id, { ...figure, value: 1 }]),
      ) as Scoreboard["figures"],
    };
    expect(exitCodeFor(measured)).toBe(0);
    expect(EXIT_UNMEASURED).not.toBe(0);
    expect(EXIT_UNMEASURED).not.toBe(1);

    const oneMissing: Scoreboard = {
      ...measured,
      figures: { ...measured.figures, airportsMissing: scoreboard.figures.airportsMissing },
    };
    expect(exitCodeFor(oneMissing)).toBe(EXIT_UNMEASURED);
  });

  it("writes the scoreboard to one JSON file and returns the exit code", async () => {
    const out = join(dir, "scoreboard.json");
    const code = await run(["--out", out, "--pairs", noPairsFile()]);
    const written = JSON.parse(readFileSync(out, "utf8")) as Scoreboard;
    expect(Object.keys(written)).toEqual(["generatedAtUtc", "packageVersion", "figures"]);
    expect(Object.keys(written.figures)).toEqual([...FIGURE_IDS]);
    expect(code).toBe(exitCodeFor(written));
    expect(code).toBe(EXIT_UNMEASURED);
  });
});
