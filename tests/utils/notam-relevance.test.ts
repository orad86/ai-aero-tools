// One NOTAM against one flight: LLBG to LTAC at FL360 on 2026-12-30, 0500-0700Z, LTAI as alternate.

import { describe, expect, it } from "vitest";

import { buildFlightPath, type NotamFlight } from "../../src/utils/notam/flight-path";
import { parseNotamGeo } from "../../src/utils/notam/notam-parser";
import { assessNotam, type ComparableNotam } from "../../src/utils/notam/notam-relevance";

const LLBG = { icao: "LLBG", latitude: 32.01, longitude: 34.89 };
const LTAC = { icao: "LTAC", latitude: 40.13, longitude: 33.0 };
const LTAI = { icao: "LTAI", latitude: 36.9, longitude: 30.79 };

const FLIGHT: NotamFlight = {
  airports: [LLBG, LTAC, LTAI],
  routePoints: [LLBG, { latitude: 36.0, longitude: 33.5 }, LTAC],
  departureMs: Date.parse("2026-12-30T05:00:00Z"),
  arrivalMs: Date.parse("2026-12-30T07:00:00Z"),
  cruiseAltitudeFt: 36_000,
  corridorNm: 25,
  verticalMarginFt: 2000,
  timeMarginMin: 60,
  terminalRadiusNm: 100,
};
const AIRPORTS = new Set(["LLBG", "LTAC", "LTAI"]);

interface Given extends Partial<ComparableNotam> {
  /** Q-line levels, position and radius. */
  q?: string;
  limits?: string;
}

/** An area on the route at 35°N, outside both terminal areas, valid all day. */
function notam({ q = "000/999/3500N03352E005", limits = "", ...rest }: Given = {}) {
  const text = `A0001/26 NOTAMN\nQ) LCCC/QWELW/IV/BO/W/${q}\nA) LCCC B) 2612300000 C) 2612302359\nE) EXERCISE WILL TAKE PLACE.\n${limits}`;
  return {
    location: "LCCC",
    qcode: "QWELW",
    category: "operational" as const,
    startUtc: "2026-12-30T00:00:00Z",
    endUtc: "2026-12-30T23:59:00Z",
    isEndEstimated: false,
    schedule: null,
    text,
    geo: parseNotamGeo(text),
    ...rest,
  };
}
const assess = (given: Given = {}, flight: Partial<NotamFlight> = {}) =>
  assessNotam(notam(given), buildFlightPath({ ...FLIGHT, ...flight }), AIRPORTS);

describe("route NOTAMs", () => {
  it("keeps airspace on the route at the flight's level and time", () => {
    expect(assess()).toMatchObject({ isDropped: false, relevance: "affects_route" });
  });

  it("drops an area farther than the corridor, and keeps it when the corridor is widened", () => {
    const q = "000/999/3500N03252E005"; // about 44 NM west of the route
    expect(assess({ q })).toMatchObject({ isDropped: true });
    expect(assess({ q }).reason).toMatch(/^Position: 4\d NM from the route/);
    expect(assess({ q }, { corridorNm: 60 }).isDropped).toBe(false);
  });

  it("measures to a polygon in the text as well as to the Q-line circle", () => {
    const geo = parseNotamGeo(
      "Q) LCCC/QWELW/IV/BO/W/000/999/3500N03200E010\nE) AREA BOUNDED BY 3510N03350E 3510N03200E 3450N03200E 3450N03350E",
    );
    expect(assess({ geo }).isDropped).toBe(false);
  });

  it("drops a level below cruise en route but keeps it near an airport", () => {
    expect(assess({ q: "000/100/3500N03352E005" }).reason).toMatch(/^Level: the surface to 10,000/);
    expect(assess({ q: "000/100/3930N03310E005" }).isDropped).toBe(false);
  });

  it("uses F) and G) before the Q-line, and no upper limit given above ground", () => {
    const q = "000/999/3500N03352E005";
    expect(assess({ q, limits: "F) SFC G) FL120" }).isDropped).toBe(true);
    expect(assess({ q, limits: "F) SFC G) 3000M AMSL" }).isDropped).toBe(true);
    expect(assess({ q, limits: "F) SFC G) 400FT AGL" }).isDropped).toBe(false);
    expect(assess({ q, limits: "F) SFC G) UNL" }).isDropped).toBe(false);
  });

  it("compares with the time it is passed, not just the flight's times", () => {
    // Passed at about 0545Z: active 0640-0700Z counts only with a wide margin.
    const late = { startUtc: "2026-12-30T06:55:00Z" };
    expect(assess(late).reason).toMatch(/^Starts 2026-12-30 06:55Z, after the flight's passage/);
    expect(assess(late, { timeMarginMin: 120 }).isDropped).toBe(false);
  });

  it("drops before and after the flight, but never past an estimated end", () => {
    expect(assess({ startUtc: "2026-12-31T00:00:00Z" }).reason).toMatch(/^Starts /);
    const ended = { startUtc: "2026-12-01T00:00:00Z", endUtc: "2026-12-29T00:00:00Z" };
    expect(assess(ended).reason).toMatch(/^Ends /);
    expect(assess({ ...ended, isEndEstimated: true }).isDropped).toBe(false);
  });

  it("applies a schedule it can read and keeps one it can't", () => {
    expect(assess({ schedule: "DAILY 1900-0300" }).reason).toMatch(/^Schedule DAILY 1900-0300/);
    expect(assess({ schedule: "0400-1600" })).toMatchObject({ relevance: "affects_route" });
    expect(assess({ schedule: "SR-SS" })).toMatchObject({
      relevance: "not_ruled_out",
      reason: "Can't rule out: schedule SR-SS not read.",
    });
  });

  it.each(["000/999/3500N03000E999", "000/999/3500N03000E"])(
    "does not take a missing radius as a position (%s)",
    (q) => {
      expect(assess({ q })).toMatchObject({ relevance: "not_ruled_out" });
    },
  );

  it("keeps a NOTAM with no Q-line and no times", () => {
    const bare = { geo: null, startUtc: null, endUtc: null, text: "GPS UNRELIABLE" };
    expect(assess(bare).reason).toBe("Can't rule out: no position given; no start time.");
  });

  it("sorts a checklist last", () => {
    expect(assess({ qcode: "QKKKK", geo: null })).toMatchObject({ relevance: "other" });
  });

  it("covers the way to an alternate, at any level and later than the arrival", () => {
    const q = "000/050/3830N03150E005"; // between LTAC and LTAI, far from the route
    const late = { q, startUtc: "2026-12-30T08:30:00Z" };
    expect(assess(late, { terminalRadiusNm: 150 }).isDropped).toBe(false);
    const noAlternate = { terminalRadiusNm: 150, airports: [LLBG, LTAC] };
    expect(assess({ q }, noAlternate).reason).toMatch(/^Position: /);
  });

  it("measures across the antimeridian", () => {
    const route = [
      { latitude: 0, longitude: 178 },
      { latitude: 0, longitude: -178 },
    ];
    const pacific = { airports: [], routePoints: route, terminalRadiusNm: 0 };
    expect(assess({ q: "000/999/0010N17950W005" }, pacific).isDropped).toBe(false);
    expect(assess({ q: "000/999/0010N00000E005" }, pacific).isDropped).toBe(true);
  });
});

describe("the flight's own airports", () => {
  const closed = { location: "LTAC", qcode: "QMRLC", category: "critical" as const };

  it("never drops their NOTAMs on position or level", () => {
    expect(assess({ ...closed, q: "000/001/0000N00000E005" })).toMatchObject({
      relevance: "airport_outage",
      reason: "Closure or outage at LTAC during the flight.",
    });
    expect(assess({ location: "LTAC", qcode: "QMXLC" })).toMatchObject({ relevance: "other" });
  });

  it("drops them on time, and says when their hours could not be read", () => {
    expect(assess({ ...closed, startUtc: "2027-01-15T16:00:00Z" }).isDropped).toBe(true);
    expect(assess({ ...closed, schedule: "1600-1800 1900-2100" }).isDropped).toBe(true);
    expect(assess({ ...closed, schedule: "SR-SS" })).toMatchObject({
      relevance: "airport_outage",
      reason: expect.stringContaining("schedule SR-SS not read") as string,
    });
  });
});
