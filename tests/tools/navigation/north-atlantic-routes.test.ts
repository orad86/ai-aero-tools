// The North Atlantic tracks change every day; what they join on each side does not. Every oceanic
// exit and entry point of the North American Routes (FAA NASR PFR, AIRAC 2026-11-26) must route on
// airways, without a gap flown direct, to and from the main US airports, within the detour note's
// 25 % of the great circle. Bundled data only, no network.

import { describe, expect, it } from "vitest";

import { findEnrouteRouteTool } from "../../../src/tools/navigation";

/** Points where westbound NARs leave the ocean, and eastbound NARs enter it. */
const WESTBOUND_EXITS =
  "ALLRY AVUTI BOKTO BUDAR CARAC CUDDY DORYY DOVEY ELSIR ENNSO HOIST IBERG IRLOK JANJO JAROM JOBOC JOOPY KODIK LOMSI MELDI MUSAK NEEKO NICSO OMSAT PELTU PORTI RAFIN RELIC RIKAL SAVRY SAXAN SUPRY TOXIT TUDEP UMESI URTAK VESMI".split(
    " ",
  );
const EASTBOUND_ENTRIES =
  "ALLRY AVUTI BOKTO BUDAR CARAC CUDDY DORYY ELSIR ENNSO HOIST IBERG IRLOK JANJO JAROM JOBOC JOOPY KODIK LOMSI MELDI MUSAK NEEKO NICSO OMSAT PELTU PORTI RAFIN RELIC RIKAL SAXAN SLATN SUPRY TUDEP UMESI URTAK VESMI".split(
    " ",
  );
const AIRPORTS = ["KATL", "KBOS", "KDTW", "KEWR", "KIAD", "KJFK", "KMIA", "KORD", "KPHL"];

/**
 * Known gaps, each over 25 % longer. The eastbound NARs into CUDDY, URTAK and VESMI start at
 * Canadian fixes (BAREE, YBC, YDP): the domestic part needs Canada's airways, which have no open
 * source. From Boston and Newark the coastal fix TOPPS is reached on a departure procedure and a
 * direct clearance; at high level only Q913 from the west joins it. KBOS to JOBOC and SLATN is not
 * a published pairing (the NARs start south of New York).
 */
const EASTBOUND_GAPS: Record<string, string[]> = {
  KBOS: "AVUTI BOKTO CARAC CUDDY DORYY JOBOC SLATN URTAK VESMI".split(" "),
  KEWR: "AVUTI BOKTO CUDDY DORYY URTAK VESMI".split(" "),
  KIAD: ["CUDDY", "URTAK", "VESMI"],
  KJFK: ["CUDDY", "URTAK", "VESMI"],
  KPHL: ["CUDDY", "URTAK", "VESMI"],
};

/** Each case routes 9 to 35 pairs; coverage instrumentation slows the search. */
const TIMEOUT_MS = 60_000;

const DETOUR = /longer than the great circle|No airway connects|flown direct|ignores them/;

async function problems(from: string, to: string): Promise<string | null> {
  const result = await findEnrouteRouteTool.execute({ waypoints: [from, to], cruiseLevel: "F350" });
  if (!result.success) return `${from}-${to}: ${result.error}`;
  const notes = result.data.notes.filter((note) => DETOUR.test(note));
  if (!result.data.isDirectFallback && notes.length === 0) return null;
  return `${from}-${to} ${result.data.routeString}: ${notes.join(" ")}`;
}

describe("North Atlantic: NAR exit and entry points to the US airports", () => {
  it.each(WESTBOUND_EXITS)(
    "westbound from %s",
    async (exit) => {
      const found = await Promise.all(AIRPORTS.map((airport) => problems(exit, airport)));
      expect(found.filter(Boolean)).toEqual([]);
    },
    TIMEOUT_MS,
  );

  it.each(AIRPORTS)(
    "eastbound from %s",
    async (airport) => {
      const gaps = EASTBOUND_GAPS[airport] ?? [];
      const entries = EASTBOUND_ENTRIES.filter((entry) => !gaps.includes(entry));
      const found = await Promise.all(entries.map((entry) => problems(airport, entry)));
      expect(found.filter(Boolean)).toEqual([]);
    },
    TIMEOUT_MS,
  );

  it("flies a westbound track's NAR to the coast: JANJO to KJFK on N704B", async () => {
    const result = await findEnrouteRouteTool.execute({
      waypoints: ["JANJO", "KJFK"],
      cruiseLevel: "F350",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.routeString).toMatch(/^JANJO N7\d\dB /);
  });
});
