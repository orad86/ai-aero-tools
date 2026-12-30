// check_plan_assumptions: aviationweather.gov is stubbed by URL, the NOTAM sources are mocked.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { notamifyMock, skylinkMock } = vi.hoisted(() => ({
  notamifyMock: vi.fn(),
  skylinkMock: vi.fn(),
}));
vi.mock("../../../src/utils/notam-api", () => ({
  NOTAMIFY_HOST: "api.notamify.com",
  fetchNotamifyNotams: notamifyMock,
}));
vi.mock("../../../src/utils/notam/skylink", () => ({
  SKYLINK_HOST: "data.skylinkapi.com",
  SKYLINK_KEY_ENV: "SKYLINK_NOTAM_API_KEY",
  fetchSkylinkNotams: skylinkMock,
}));

import {
  checkPlanAssumptionsTool,
  type AssumptionResult,
  type PlanAssumptionsResult,
} from "../../../src/tools/flight-planning/check-plan-assumptions";
import { facilityEffect } from "../../../src/tools/flight-planning/check-plan-assumptions/facility-effect";
import { stubFetch, type StubReply } from "../../helpers/stub-fetch";

const NOW = "2026-12-29T12:00:00Z";
const at = (hour: number) => Date.parse("2026-12-29T00:00:00Z") / 1000 + hour * 3600;
const utc = (hour: number) => new Date(at(hour) * 1000).toISOString();
/** 14:00 to 18:00 UTC today. */
const WINDOW = { fromUtc: utc(14), toUtc: utc(18) };

const period = (from: number, to: number, overrides: Record<string, unknown> = {}) => ({
  timeFrom: at(from),
  timeTo: at(to),
  wdir: 270,
  wspd: 10,
  visib: "6+",
  clouds: [{ cover: "BKN", base: 2500, type: null }],
  ...overrides,
});
const taf = (periods: unknown[] = [period(6, 30)], validTo = 30) => ({
  icaoId: "LLBG",
  issueTime: utc(5),
  validTimeFrom: at(6),
  validTimeTo: at(validTo),
  rawTAF: "TAF LLBG 290500Z",
  fcsts: periods,
});
const AIRPORT = {
  icaoId: "LLBG",
  lat: 32.01,
  lon: 34.88,
  runways: ["08/26", "12/30", "03/21"].map((id) => ({ id, dimension: "9000x150", surface: "A" })),
};
/** A square around LLBG (32.0 N 34.9 E). */
const sigmet = (raw: string, hours: [number, number], overrides: Record<string, unknown> = {}) => ({
  firId: "LLLL",
  hazard: "TURB",
  qualifier: "SEV",
  base: 20000,
  top: 38000,
  validTimeFrom: at(hours[0]),
  validTimeTo: at(hours[1]),
  rawSigmet: raw,
  coords: [
    { lat: 31.5, lon: 34.5 },
    { lat: 31.5, lon: 35.5 },
    { lat: 32.5, lon: 35.5 },
    { lat: 32.5, lon: 34.5 },
  ],
  ...overrides,
});
const notam = (
  id: string,
  qcode: string,
  text: string,
  overrides: Record<string, string> = {},
) => ({
  raw: `${id} NOTAMN\nQ) LLLL/${qcode}/IV/NBO/A/000/999/3201N03453E005\nA) LLBG B) 2612290000 C) 2612312359\nE) ${text}`,
  notam_id: id,
  location: "LLBG",
  effective: "202612290000",
  expiration: "202612312359",
  body: text,
  q_code: qcode,
  ...overrides,
});

const replies = (overrides: Record<string, StubReply> = {}): Record<string, StubReply> => ({
  "/taf?": { status: 200, body: [taf()] },
  "/airport?": { status: 200, body: [AIRPORT] },
  "/isigmet?": { status: 200, body: [] },
  "/airsigmet?": { status: 200, body: [] },
  ...overrides,
});
const withTaf = (...periods: unknown[]) =>
  stubFetch(replies({ "/taf?": { status: 200, body: [taf(periods)] } }));
const withNotams = (...notams: unknown[]) =>
  skylinkMock.mockResolvedValue({ notams, feedProblem: null });
const withSigmets = (...sigmets: unknown[]) =>
  stubFetch(replies({ "/isigmet?": { status: 200, body: sigmets } }));

async function runAll(assumptions: unknown[]): Promise<PlanAssumptionsResult> {
  const answer = await checkPlanAssumptionsTool.execute({ assumptions });
  if (!answer.success || !answer.data) throw new Error(answer.error);
  return answer.data;
}
async function run(assumption: Record<string, unknown>): Promise<AssumptionResult> {
  const [result] = (await runAll([{ ...WINDOW, ...assumption }])).results;
  if (!result) throw new Error("no result");
  return result;
}
async function errorOf(assumption: Record<string, unknown>): Promise<string> {
  const answer = await checkPlanAssumptionsTool.execute({
    assumptions: [{ ...WINDOW, ...assumption }],
  });
  expect(answer.success).toBe(false);
  return answer.error ?? "";
}

const minima = (overrides: Record<string, unknown> = {}) =>
  run({ type: "weather_minima", icao: "LLBG", minCeilingFt: 1000, ...overrides });
const wind = (overrides: Record<string, unknown> = {}) =>
  run({
    type: "runway_wind",
    icao: "LLBG",
    runway: "26",
    runwayHeadingDeg: 270,
    maxCrosswindKt: 15,
    ...overrides,
  });
const facility = (overrides: Record<string, unknown> = {}) =>
  run({
    type: "facility_available",
    icao: "LLBG",
    facility: "runway",
    identifier: "26",
    ...overrides,
  });
const ROUTE = [
  { latitude: 32, longitude: 34.9 },
  { latitude: 34.9, longitude: 33.6 },
];
const route = (overrides: Record<string, unknown> = {}) =>
  run({
    type: "no_sigmet",
    routePoints: ROUTE,
    altitudeFt: 36000,
    fromUtc: utc(13),
    toUtc: utc(15),
    ...overrides,
  });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
  skylinkMock.mockReset();
  withNotams();
  notamifyMock.mockReset();
  vi.stubEnv("SKYLINK_NOTAM_API_KEY", "test");
  vi.stubEnv("NOTAMIFY_API_KEY", "");
  stubFetch(replies());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("weather_minima", () => {
  it("holds with the margin to each limit", async () => {
    const result = await minima({ minVisibilityM: 5000, label: "alternate" });
    expect(result).toMatchObject({ status: "holds", label: "alternate", type: "weather_minima" });
    expect(result.limits).toEqual([
      expect.objectContaining({
        measure: "ceiling",
        unit: "ft",
        limit: 1000,
        prevailing: { value: 2500, margin: 1500, ...WINDOW },
        possible: null,
      }),
      expect.objectContaining({
        measure: "visibility",
        prevailing: { value: null, margin: null, ...WINDOW },
      }),
    ]);
    expect(result.evidence).toEqual([
      { source: "TAF", id: null, reason: null, text: "TAF LLBG 290500Z" },
    ]);
  });

  it("is broken when the prevailing forecast goes below the limit, and says when", async () => {
    withTaf(
      period(6, 16),
      period(16, 30, { fcstChange: "FM", clouds: [{ cover: "OVC", base: 400, type: null }] }),
    );
    const result = await minima();
    expect(result.status).toBe("broken");
    expect(result.limits[0]?.prevailing).toEqual({
      value: 400,
      margin: -600,
      fromUtc: utc(16),
      toUtc: utc(18),
    });
    expect(result.summary).toContain("ceiling 400 ft, beyond the limit of 1,000 ft");
  });

  it("is at risk when only a TEMPO group goes below the limit", async () => {
    withTaf(
      period(6, 30),
      period(15, 17, {
        fcstChange: "TEMPO",
        wdir: null,
        wspd: null,
        visib: 0.5,
        clouds: [{ cover: "BKN", base: 600, type: null }],
      }),
    );
    const result = await minima({ minVisibilityM: 1500 });
    expect(result.status).toBe("at_risk");
    expect(result.limits[0]).toMatchObject({
      prevailing: { value: 2500 },
      possible: { value: 600, fromUtc: utc(15), toUtc: utc(17) },
    });
    expect(result.limits[1]?.possible).toMatchObject({ value: 800, margin: -700 });
  });

  it("counts a worsening BECMG from the start of its period", async () => {
    withTaf(
      period(6, 17),
      period(17, 30, {
        fcstChange: "BECMG",
        timeBec: at(19),
        clouds: [{ cover: "OVC", base: 300, type: null }],
      }),
    );
    const result = await minima();
    expect(result.status).toBe("broken");
    expect(result.limits[0]?.prevailing?.fromUtc).toBe(utc(17));
  });

  it("counts a BECMG that starts with the TAF, whose base forecast the source runs to the end", async () => {
    withTaf(
      period(6, 30),
      period(6, 30, {
        fcstChange: "BECMG",
        timeBec: at(9),
        clouds: [{ cover: "OVC", base: 300, type: null }],
      }),
    );
    expect(await minima()).toMatchObject({
      status: "broken",
      limits: [{ prevailing: { value: 300 } }],
    });
  });

  it("is unknown for hours after the TAF ends", async () => {
    stubFetch(replies({ "/taf?": { status: 200, body: [taf([period(6, 16)], 16)] } }));
    const result = await minima();
    expect(result.status).toBe("unknown");
    expect(result.summary).toContain("no forecast to compare for 2026-12-29 16:00Z to 18:00Z");
  });

  it("is unknown without a TAF, and never holds", async () => {
    stubFetch(replies({ "/taf?": { status: 200, body: [] } }));
    expect(await minima()).toMatchObject({ status: "unknown", evidence: [] });
  });
});

describe("runway_wind", () => {
  it("compares the crosswind and tailwind with their limits", async () => {
    withTaf(period(6, 30, { wdir: 60, wspd: 20 }));
    const result = await wind({ maxCrosswindKt: 20, maxTailwindKt: 10 });
    expect(result.status).toBe("broken");
    expect(result.limits.map(({ prevailing }) => prevailing?.value)).toEqual([10, 17.3]);
    expect(result.summary).toContain("tailwind 17.3 kt, beyond the limit of 10 kt");
  });

  it("uses the gust unless told not to", async () => {
    withTaf(period(6, 30, { wdir: 360, wspd: 12, wgst: 25 }));
    expect((await wind()).status).toBe("broken");
    const steady = await wind({ includeGusts: false });
    expect(steady.status).toBe("holds");
    expect(steady.notes.join(" ")).toContain("gusts are ignored");
  });

  it("is at most at risk from a variable wind", async () => {
    withTaf(period(6, 30, { wdir: "VRB", wspd: 18 }));
    const result = await wind();
    expect(result.status).toBe("at_risk");
    expect(result.limits[0]).toMatchObject({ prevailing: null, possible: { value: 18 } });
  });

  it("derives the heading from the designator and says so", async () => {
    const result = await wind({ runwayHeadingDeg: undefined });
    expect(result.notes[0]).toMatch(/Runway 26 taken as 26\d° true/);
  });

  it("does not check a runway the airport doesn't have", async () => {
    const result = await wind({ runway: "14" });
    expect(result.status).toBe("unknown");
    expect(result.summary).toContain("it lists 03, 08, 12, 21, 26, 30");
  });

  it("checks the wind without the runway list, and says so", async () => {
    stubFetch(replies({ "/airport?": { status: 404 } }));
    const result = await wind();
    expect(result.status).toBe("holds");
    expect(result.notes.join(" ")).toContain("designator was not verified");
  });
});

describe("facility_available", () => {
  it("holds when no NOTAM is against the runway", async () => {
    withNotams(notam("A0001/26", "QMRLC", "RWY 12/30 CLSD"));
    expect(await facility()).toMatchObject({ status: "holds", evidence: [] });
  });

  it("is broken by a closure in the window, quoted", async () => {
    withNotams(notam("A0002/26", "QMRLC", "RWY 08/26 CLSD DUE WIP"));
    const result = await facility({ identifier: "8" });
    expect(result.status).toBe("broken");
    expect(result.evidence).toEqual([
      expect.objectContaining({
        source: "NOTAM",
        id: "A0002/26",
        reason: "Puts runway 08 out of use.",
        text: expect.stringContaining("RWY 08/26 CLSD DUE WIP"),
      }),
    ]);
  });

  it("takes every runway and ILS with a closed aerodrome", async () => {
    withNotams(notam("A0003/26", "QFALC", "AD CLSD"));
    expect((await facility()).status).toBe("broken");
    expect((await facility({ facility: "ils" })).status).toBe("broken");
  });

  it("skips a closure outside the window", async () => {
    withNotams(
      notam("A0004/26", "QMRLC", "RWY 08/26 CLSD", {
        raw: "A0004/26 NOTAMN\nQ) LLLL/QMRLC/IV/NBO/A/000/999/3201N03453E005\nA) LLBG B) 2612301000 C) 2612301200\nE) RWY 08/26 CLSD",
        effective: "202612301000",
        expiration: "202612301200",
      }),
    );
    expect((await facility()).status).toBe("holds");
  });

  it("is at risk from a schedule it can't read", async () => {
    withNotams(
      notam("A0005/26", "QMRLC", "RWY 08/26 CLSD", {
        raw: "A0005/26 NOTAMN\nQ) LLLL/QMRLC/IV/NBO/A/000/999/3201N03453E005\nA) LLBG B) 2612290000 C) 2612312359\nD) SR-SS\nE) RWY 08/26 CLSD",
      }),
    );
    const result = await facility();
    expect(result.status).toBe("at_risk");
    expect(result.evidence[0]?.reason).toContain("check its times");
  });

  it("lists NOTAMs that only name the runway in a note", async () => {
    withNotams(notam("A0006/26", "QMRXX", "RWY 26 LEAD OFF LGT U/S"));
    const result = await facility();
    expect(result.status).toBe("holds");
    expect(result.notes.join(" ")).toContain("A0006/26");
  });

  it("is unknown when nothing is found in a stale feed", async () => {
    skylinkMock.mockResolvedValue({
      notams: [notam("A0001/26", "QMRLC", "RWY 12/30 CLSD")],
      feedProblem: "stale",
    });
    expect((await facility()).status).toBe("unknown");
  });

  it("finds a navaid by its ident and says the ident is not verified", async () => {
    withNotams(notam("A0007/26", "QNVAS", "VOR/DME BGN 113.5 U/S"));
    const result = await facility({ facility: "navaid", identifier: "BGN" });
    expect(result.status).toBe("broken");
    expect(result.notes.join(" ")).toContain("was not verified");
    expect((await facility({ facility: "navaid", identifier: "NAT" })).status).toBe("holds");
  });
});

describe("facilityEffect", () => {
  const effect = (
    kind: "runway" | "ils" | "navaid",
    identifier: string,
    qcode: string | null,
    text: string,
    location = "LLBG",
  ) => facilityEffect({ location, qcode, text }, { icao: "LLBG", kind, identifier });

  it.each([
    ["runway", "12", "QMRLT", "RWY 12 CLSD FOR TKOF ONLY", "limited"],
    ["runway", "03R", "QMRLC", "RWY 03R/21L CLSD", "out_of_use"],
    ["runway", "03L", "QMRLC", "RWY 03R/21L CLSD", null],
    ["runway", "03L", "QMRLC", "RWY 03/21 CLSD", "limited"],
    ["runway", "09", "QMRLC", "RWY 9/27 CLSD", "out_of_use"],
    ["runway", "26", "QMRXX", "RWY 08/26 CLSD WHEN LVP IN FORCE", "limited"],
    ["runway", "26", "QMRXX", "RWY 08/26 ENTRY/EXIT AT K CLSD", "mentioned"],
    ["runway", "26", null, "RWY 08/26 CLSD", "limited"],
    ["runway", "26", null, "AD CLSD", "limited"],
    ["runway", "26", "QFALT", "AD NOT AVBL AS ALTN FOR B748", "limited"],
    ["runway", "26", "QFAHX", "CONCENTRATION OF BIRDS", null],
    ["runway", "26", "QOBCE", "CRANE 500M FM THR RWY 26", "mentioned"],
    ["runway", "26", "QMRAK", "RWY 08/26 RESUMED NORMAL OPS", "mentioned"],
    ["ils", "26", "QILAS", "ILS LOC RWY 26 U/S", "out_of_use"],
    ["ils", "26", "QICAS", "ILS RWY 12 U/S", null],
    ["ils", "26", "QIDAS", "ILS DME RWY 26 U/S", "limited"],
    ["ils", "26", "QITAU", "ILS RWY 26 CAT II NA", "limited"],
    ["ils", "26", "QPICH", "ILS RWY 26 (CAT II)... PROCEDURE NA", "limited"],
    ["ils", "26", "QPICH", "ILS OR LOC RWY 26... DA 304", "mentioned"],
    ["ils", "26", "QPIAU", "RNP RWY 26 NOT AVBL", "mentioned"],
    ["ils", "26", null, "TWY K HLDG PSN SIGN FOR ILS FOR RWY 08/26 LGT U/S", "mentioned"],
    ["ils", "26", "QMRLC", "RWY 08/26 CLSD", "out_of_use"],
    ["navaid", "BGN", "QNDAS", "DME PART OF VOR BGN U/S", "limited"],
    ["navaid", "BGN", "QNMXX", "VOR/DME BGN NOT MNT", "limited"],
    ["navaid", "BGN", "QARLC", "L53 CLSD BTN ABIMI-BGN", null],
    ["navaid", "BGN", null, "VOR BGN U/S", "limited"],
  ] as const)("%s %s: %s %s → %s", (kind, identifier, qcode, text, expected) => {
    expect(effect(kind, identifier, qcode, text)).toBe(expected);
  });

  it("ignores another airport's runway in an FIR's list", () => {
    expect(effect("runway", "26", "QMRLC", "RWY 08/26 CLSD", "LLHA")).toBeNull();
  });
});

describe("no_sigmet", () => {
  it("holds when none is listed and none can still be issued for later", async () => {
    expect((await route()).status).toBe("holds");
  });

  it("is broken by a SIGMET at the level in the window, once per SIGMET", async () => {
    withSigmets(sigmet("LLLL SIGMET 1", [11, 15]), sigmet("LLLL SIGMET 1", [11, 15]));
    const result = await route();
    expect(result.status).toBe("broken");
    expect(result.evidence).toHaveLength(1);
    expect(result.evidence[0]).toMatchObject({ source: "SIGMET", text: "LLLL SIGMET 1" });
  });

  it("counts one that is issued but not yet in force", async () => {
    withSigmets(sigmet("LLLL SIGMET 2", [14, 17]));
    expect((await route()).status).toBe("broken");
  });

  it("ignores one at another level", async () => {
    withSigmets(sigmet("LLLL SIGMET 3", [11, 15], { base: 0, top: 10000 }));
    expect((await route()).status).toBe("holds");
  });

  it("is at risk when the SIGMET gives no level", async () => {
    withSigmets(sigmet("LLLL SIGMET 4", [11, 15], { base: null, top: null }));
    expect((await route()).status).toBe("at_risk");
  });

  it("is unknown when a SIGMET there ends before the window", async () => {
    withSigmets(sigmet("LLLL SIGMET 5", [9, 13]));
    const result = await route({ fromUtc: utc(14) });
    expect(result.status).toBe("unknown");
    expect(result.evidence[0]?.reason).toContain("may be renewed");
  });

  it("is unknown beyond the hours SIGMETs are issued for", async () => {
    const result = await route({ toUtc: utc(20) });
    expect(result.status).toBe("unknown");
    expect(result.summary).toContain("at most 4 hours ahead");
  });

  it("is unknown when a list fails", async () => {
    stubFetch(replies({ "/airsigmet?": { status: 404 } }));
    const result = await route();
    expect(result.status).toBe("unknown");
    expect(result.summary).toContain("US SIGMET list failed");
  });
});

describe("the whole answer", () => {
  it("keeps the order, counts the statuses and leaves other assumptions unknown", async () => {
    const answer = await runAll([
      { type: "other", label: "slot holds" },
      { type: "weather_minima", icao: "LLBG", minCeilingFt: 3000, ...WINDOW },
      { type: "weather_minima", icao: "LLBG", minCeilingFt: 1000, ...WINDOW },
    ]);
    expect(answer.results.map(({ status }) => status)).toEqual(["unknown", "broken", "holds"]);
    expect(answer.statusCounts).toEqual({ holds: 1, at_risk: 0, broken: 1, unknown: 1 });
    expect(answer.checkedAtUtc).toBe("2026-12-29T12:00:00.000Z");
  });

  it("answers the rest when one source fails", async () => {
    vi.stubEnv("SKYLINK_NOTAM_API_KEY", "");
    const answer = await runAll([
      { type: "facility_available", icao: "LLBG", facility: "runway", identifier: "26", ...WINDOW },
      { type: "weather_minima", icao: "LLBG", minCeilingFt: 1000, ...WINDOW },
    ]);
    expect(answer.results.map(({ status }) => status)).toEqual(["unknown", "holds"]);
    expect(answer.results[0]?.summary).toContain("Could not be checked");
  });

  it("loads each report once", async () => {
    await runAll([
      { type: "facility_available", icao: "LLBG", facility: "runway", identifier: "26", ...WINDOW },
      { type: "facility_available", icao: "LLBG", facility: "ils", identifier: "12", ...WINDOW },
    ]);
    expect(skylinkMock).toHaveBeenCalledTimes(1);
  });

  it("checks only the part of a window still ahead", async () => {
    expect((await minima({ fromUtc: utc(6) })).limits[0]?.prevailing?.fromUtc).toBe(utc(12));
    const over = await minima({ fromUtc: utc(6), toUtc: utc(8) });
    expect(over).toMatchObject({ status: "unknown" });
    expect(over.summary).toContain("The window is over");
  });
});

describe("invalid arguments", () => {
  it.each([
    [{ type: "weather_minima", icao: "LLBG" }, "Give minCeilingFt, minVisibilityM or both"],
    [
      { type: "runway_wind", icao: "LLBG", runway: "26" },
      "Give maxCrosswindKt, maxTailwindKt or both",
    ],
    [
      { type: "facility_available", icao: "LLBG", facility: "ils", identifier: "BGN" },
      "runway designator for ils",
    ],
    [{ type: "weather_minima", icao: "LLBG", minCeilingFt: 1, toUtc: utc(13) }, "after fromUtc"],
    [{ type: "weather_minima", icao: "LLBG", minCeilingFt: 1, toUtc: utc(90) }, "within 48 hours"],
    [{ type: "other" }, "label"],
    [{ type: "slot" }, "type"],
  ])("%j", async (assumption, message) => {
    expect(await errorOf(assumption)).toContain(message);
  });
});
