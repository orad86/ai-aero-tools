// get_briefing_changes: aviationweather.gov is stubbed by URL, where `date=` marks the list at sinceUtc.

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

import { getBriefingChangesTool } from "../../../src/tools/weather/get-briefing-changes";
import type { BriefingChangesResult } from "../../../src/tools/weather/get-briefing-changes";
import { stubFetch, type StubReply } from "../../helpers/stub-fetch";

const NOW = "2026-12-29T12:00:00Z";
const SINCE = "2026-12-29T06:00:00Z";
const unix = (time: string) => Date.parse(time) / 1000;
const at = (hour: number, day = 29) => unix(`2026-12-${String(day)}T00:00:00Z`) + hour * 3600;

const period = (from: number, to: number, overrides: Record<string, unknown> = {}) => ({
  timeFrom: at(from),
  timeTo: at(to),
  wdir: 270,
  wspd: 10,
  visib: "6+",
  clouds: [{ cover: "FEW", base: 3000, type: null }],
  ...overrides,
});
interface TafOptions {
  icao?: string;
  raw: string;
  issued: number;
  validity?: [number, number];
  periods?: unknown[];
}
function taf({ icao = "LLBG", raw, issued, validity = [6, 30], periods }: TafOptions) {
  return {
    icaoId: icao,
    issueTime: new Date(at(issued) * 1000).toISOString(),
    validTimeFrom: at(validity[0]),
    validTimeTo: at(validity[1]),
    rawTAF: raw,
    fcsts: periods ?? [period(...validity)],
  };
}
const OLD_TAF = taf({ raw: "TAF LLBG 290500Z OLD", issued: 5 });
const metar = (icao: string, observed: string) => ({
  icaoId: icao,
  obsTime: unix(observed),
  rawOb: `METAR ${icao}`,
  clouds: [],
});

/** An international SIGMET whose square starts at the given corner (LLBG is at 32.0 N 34.9 E). */
const sigmet = (raw: string, hours: [number, number], overrides: Record<string, unknown> = {}) => {
  const [south, west] = (overrides.corner as [number, number] | undefined) ?? [31.5, 34.5];
  return {
    firId: "LLLL",
    hazard: "TURB",
    qualifier: "SEV",
    base: 20000,
    top: 36000,
    validTimeFrom: at(hours[0]),
    validTimeTo: at(hours[1]),
    rawSigmet: raw,
    coords: [
      { lat: south, lon: west },
      { lat: south, lon: west + 1 },
      { lat: south + 1, lon: west + 1 },
      { lat: south + 1, lon: west },
    ],
    ...overrides,
  };
};

const notam = (id: string, location = "LLBG", kind = "NOTAMN") => ({
  raw: `${id} ${kind}\nQ) LLLL/QMRLC/IV/NBO/A/000/999/3201N03453E005\nA) ${location} B) 2612290000 C) 2612312359\nE) RWY 12/30 CLSD`,
  notam_id: id,
  location,
  effective: "202612290000",
  expiration: "202612312359",
  body: "RWY 12/30 CLSD",
  q_code: "QMRLC",
});

const thenAndNow =
  (before: unknown[], after: unknown[]): StubReply =>
  (url) => ({ status: 200, body: url.includes("date=") ? before : after });
const DOWN: StubReply = { status: 404 };

/** Nothing changed: the same TAF, a fresh METAR and no SIGMETs. */
const quiet = (): Record<string, StubReply> => ({
  "/taf?": thenAndNow([OLD_TAF], [OLD_TAF]),
  "/metar?": { status: 200, body: [metar("LLBG", "2026-12-29T11:50:00Z")] },
  "/isigmet?": thenAndNow([], []),
  "/airsigmet?": thenAndNow([], []),
});

async function run(input: Record<string, unknown> = {}): Promise<BriefingChangesResult> {
  const answer = await getBriefingChangesTool.execute({
    icaos: ["LLBG"],
    sinceUtc: SINCE,
    ...input,
  });
  if (!answer.success || !answer.data) throw new Error(answer.error);
  return answer.data;
}
const ids = (...keys: string[]) => [{ icao: "LLBG", ids: keys, source: "SkyLink" }];

const KEYS = ["SKYLINK_NOTAM_API_KEY", "NOTAMIFY_API_KEY"] as const;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
  skylinkMock.mockReset();
  skylinkMock.mockResolvedValue({ notams: [notam("A0001/26")], feedProblem: null });
  notamifyMock.mockReset();
  for (const key of KEYS) vi.stubEnv(key, "");
  vi.stubEnv("SKYLINK_NOTAM_API_KEY", "test");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the answer as a whole", () => {
  it("says false only when everything was compared and nothing changed", async () => {
    const calls = stubFetch(quiet());
    const result = await run({ previousNotams: ids("LLBG A0001/26") });
    expect(result.hasChanges).toBe(false);
    expect(result.unavailable).toEqual([]);
    expect(result.reportIssues).toEqual([]);
    expect(result.tafs[0]).toMatchObject({
      status: "unchanged",
      isSignificant: false,
      previousRaw: null,
      currentRaw: OLD_TAF.rawTAF,
    });
    expect(calls.filter((url) => url.includes("date=2026-12-29T06%3A00%3A00Z"))).toHaveLength(3);
  });

  it("says null, not false, when NOTAMs were not compared, and returns their IDs", async () => {
    stubFetch(quiet());
    const result = await run();
    expect(result.hasChanges).toBeNull();
    expect(result.notams).toMatchObject({ comparedIcaos: [], new: [], newCount: 0, gone: [] });
    expect(result.notamIds).toEqual(ids("LLBG A0001/26"));
    expect(result.notes.join(" ")).toMatch(/NOTAMs of LLBG were not compared/);
  });

  it("says null when a source is down, and names it", async () => {
    stubFetch({ ...quiet(), "/isigmet?": DOWN, "/metar?": DOWN });
    const result = await run({ previousNotams: ids("LLBG A0001/26") });
    expect(result.hasChanges).toBeNull();
    expect(result.unavailable.map(({ source }) => source)).toEqual([
      "METAR",
      "international SIGMETs at sinceUtc",
      "international SIGMETs now",
    ]);
    expect(result.reportIssues).toEqual([]);
  });

  it("does not call a TAF new or missing when one of the two lists failed", async () => {
    stubFetch({
      ...quiet(),
      "/taf?": (url) => (url.includes("date=") ? DOWN : { status: 200, body: [OLD_TAF] }),
    });
    const [change] = (await run()).tafs;
    expect(change).toMatchObject({
      status: "not_compared",
      isSignificant: null,
      currentRaw: OLD_TAF.rawTAF,
    });
  });

  it.each([
    ["2026-12-29T12:00:01Z", /must be in the past/],
    ["2026-11-29T11:00:00Z", /more than 30 days ago/],
    ["yesterday", /sinceUtc/],
  ])("refuses sinceUtc %s", async (sinceUtc, message) => {
    const calls = stubFetch(quiet());
    const answer = await getBriefingChangesTool.execute({ icaos: ["LLBG"], sinceUtc });
    expect(answer.success).toBe(false);
    expect(answer.error).toMatch(message);
    expect(calls).toEqual([]);
  });
});

describe("TAFs", () => {
  const compare = async (before: unknown[], after: unknown[]) => {
    stubFetch({ ...quiet(), "/taf?": thenAndNow(before, after) });
    const result = await run({ previousNotams: ids("LLBG A0001/26") });
    const [change] = result.tafs;
    if (!change) throw new Error("no TAF change");
    return { change, result };
  };

  it("lists a drop in visibility and ceiling once over the hours it lasts", async () => {
    const { change, result } = await compare(
      [OLD_TAF],
      [
        taf({
          raw: "TAF AMD LLBG 291100Z NEW",
          issued: 11,
          validity: [11, 30],
          periods: [
            period(11, 15),
            period(15, 20, {
              fcstChange: "FM",
              visib: 1,
              clouds: [{ cover: "OVC", base: 400, type: null }],
            }),
            period(20, 30, { fcstChange: "FM" }),
          ],
        }),
      ],
    );
    expect(change).toMatchObject({
      status: "amended",
      isSignificant: true,
      comparedFromUtc: "2026-12-29T12:00:00.000Z",
      comparedToUtc: "2026-12-30T06:00:00.000Z",
      previousRaw: OLD_TAF.rawTAF,
    });
    const hours = { fromUtc: "2026-12-29T15:00:00.000Z", toUtc: "2026-12-29T20:00:00.000Z" };
    expect(change.differences).toEqual([
      {
        ...hours,
        kind: "prevailing",
        element: "visibility",
        previous: "6 SM (10 km) or more",
        current: "1600 m",
      },
      {
        ...hours,
        kind: "prevailing",
        element: "ceiling",
        previous: "no ceiling",
        current: "400 ft",
      },
    ]);
    expect(result.hasChanges).toBe(true);
    expect(result.changeCounts.tafs).toBe(1);
  });

  it("a routine reissue with small differences is not significant", async () => {
    const { change, result } = await compare(
      [OLD_TAF],
      [
        taf({
          raw: "TAF LLBG 291100Z NEW",
          issued: 11,
          validity: [12, 36],
          periods: [period(12, 36, { wdir: 290, wspd: 14 })],
        }),
      ],
    );
    expect(change).toMatchObject({ status: "reissued", isSignificant: false, differences: [] });
    expect(result.hasChanges).toBe(false);
  });

  it("finds a thunderstorm added in a TEMPO group", async () => {
    const { change } = await compare(
      [OLD_TAF],
      [
        taf({
          raw: "TAF LLBG 291100Z NEW",
          issued: 11,
          validity: [12, 36],
          periods: [
            period(12, 36),
            {
              timeFrom: at(18),
              timeTo: at(22),
              fcstChange: "TEMPO",
              wxString: "TSRA",
              visib: "",
              clouds: [],
            },
          ],
        }),
      ],
    );
    expect(change.differences).toEqual([
      {
        fromUtc: "2026-12-29T18:00:00.000Z",
        toUtc: "2026-12-29T22:00:00.000Z",
        kind: "temporary",
        element: "weather",
        previous: "none",
        current: "TSRA",
      },
    ]);
  });

  it("does not call a BECMG that moved a change while either state is possible", async () => {
    const becoming = (from: number, complete: number) => [
      period(6, from),
      period(from, 30, {
        fcstChange: "BECMG",
        timeBec: at(complete),
        clouds: [{ cover: "OVC", base: 400, type: null }],
      }),
    ];
    const { change } = await compare(
      [taf({ raw: "TAF LLBG 290500Z OLD", issued: 5, periods: becoming(14, 16) })],
      [taf({ raw: "TAF LLBG 291100Z NEW", issued: 11, periods: becoming(15, 17) })],
    );
    expect(change.differences).toEqual([]);
  });

  it.each([
    ["new", [], [OLD_TAF]],
    ["missing", [OLD_TAF], []],
    ["cancelled", [OLD_TAF], [taf({ raw: "TAF AMD LLBG 291100Z 2906/3006 CNL", issued: 11 })]],
  ])("%s counts as a change", async (status, before, after) => {
    const { change, result } = await compare(before, after);
    expect(change).toMatchObject({ status, isSignificant: true, differences: [] });
    expect(result.changeCounts.tafs).toBe(1);
  });

  it("an airport that never had a TAF has no change", async () => {
    const { change, result } = await compare([], []);
    expect(change).toMatchObject({ status: "none", isSignificant: false });
    expect(result.hasChanges).toBe(false);
  });
});

describe("SIGMETs", () => {
  const compare = async (before: unknown[], after: unknown[], input = {}) => {
    stubFetch({ ...quiet(), "/isigmet?": thenAndNow(before, after) });
    return (await run({ previousNotams: ids("LLBG A0001/26"), ...input })).sigmets;
  };

  it("tells new, renewed, ended and expired apart", async () => {
    const { changes, unchangedCount } = await compare(
      [
        sigmet("TURB 1", [5, 9]),
        sigmet("ICE 1", [5, 14], { hazard: "ICE" }),
        sigmet("MTW 1", [5, 9], { hazard: "MTW" }),
        sigmet("VA 1", [5, 14], { hazard: "VA", qualifier: "ETNA" }),
      ],
      [
        sigmet("TURB 2", [9, 13]),
        sigmet("TS 1", [11, 15], { hazard: "TS" }),
        sigmet("VA 1", [5, 14], { hazard: "VA", qualifier: "ETNA" }),
      ],
    );
    expect(unchangedCount).toBe(1);
    expect(changes.map(({ status, raw, previousRaw }) => [status, raw, previousRaw])).toEqual([
      ["renewed", "TURB 2", "TURB 1"],
      ["new", "TS 1", null],
      ["ended", "ICE 1", null],
      ["expired", "MTW 1", null],
    ]);
  });

  it("a far area with the same FIR and hazard is not a renewal", async () => {
    const corner = [36.5, 34.5];
    const { changes } = await compare(
      [sigmet("TURB 1", [5, 9])],
      [sigmet("TURB 2", [9, 13], { corner })],
      { sigmetRadiusNm: 500 },
    );
    expect(changes.map(({ status }) => status)).toEqual(["new", "expired"]);
  });

  it("looks along the route, and leaves out what is out of range", async () => {
    const corner = [34.8, 28.5];
    const after = [sigmet("ON ROUTE", [11, 15], { corner })];
    expect((await compare([], after)).changes).toEqual([]);
    const routePoints = [
      { latitude: 32, longitude: 34.9 },
      { latitude: 37.9, longitude: 23.9 },
    ];
    const { changes } = await compare([], after, { routePoints });
    expect(changes).toMatchObject([{ status: "new", raw: "ON ROUTE", distanceNm: 0 }]);
  });

  it("reads the top of a US SIGMET given only in altitudeHi2", async () => {
    stubFetch({
      ...quiet(),
      "/airsigmet?": thenAndNow(
        [],
        [
          {
            ...sigmet("", [11, 15]),
            airSigmetType: "SIGMET",
            icaoId: "KKCI",
            altitudeHi1: null,
            altitudeHi2: 5000,
            rawAirSigmet: "SIGMET BLW 050",
          },
        ],
      ),
    });
    expect((await run()).sigmets.changes).toMatchObject([{ raw: "SIGMET BLW 050", topFt: 5000 }]);
  });

  it("an airport without a known position is unavailable, not clear", async () => {
    stubFetch(quiet());
    const result = await run({ icaos: ["LLBG", "ZZZZ"] });
    expect(result.unavailable.map(({ source }) => source)).toContain("SIGMETs near ZZZZ");
  });
});

describe("NOTAMs", () => {
  beforeEach(() => stubFetch(quiet()));
  const answer = (...notams: unknown[]) =>
    skylinkMock.mockResolvedValue({ notams, feedProblem: null });

  it("lists new ones with what they replace, and those gone", async () => {
    const replacing = notam("A0009/26", "LLBG", "NOTAMR A0002/26");
    answer(notam("A0001/26"), replacing);
    const { notams, notamIds, changeCounts } = await run({
      previousNotams: ids("LLBG A0001/26", "LLBG A0002/26"),
    });
    expect(notams.new).toMatchObject([{ id: "A0009/26", replacesId: "A0002/26" }]);
    expect(notams.new[0]).not.toHaveProperty("geo");
    expect(notams.gone).toEqual(["LLBG A0002/26"]);
    expect(changeCounts).toMatchObject({ newNotams: 1, goneNotams: 1 });
    expect(notamIds).toEqual(ids("LLBG A0001/26", "LLBG A0009/26"));
  });

  it("an answer fed back unchanged gives no changes", async () => {
    answer(notam("A0001/26"), notam("A0001/26", "LLLL"));
    const { notamIds } = await run();
    expect((await run({ previousNotams: notamIds })).hasChanges).toBe(false);
  });

  it("an incomplete answer reports nothing gone and keeps the earlier IDs", async () => {
    skylinkMock.mockResolvedValue({ notams: [notam("A0001/26")], feedProblem: "feed is stale" });
    const result = await run({ previousNotams: ids("LLBG A0001/26", "LLBG A0002/26") });
    expect(result.notams.gone).toEqual([]);
    expect(result.notamIds[0]?.ids).toEqual(["LLBG A0001/26", "LLBG A0002/26"]);
    expect(result.hasChanges).toBeNull();
    expect(result.unavailable).toMatchObject([{ source: "NOTAMs LLBG" }]);
  });

  it("a failed source keeps the earlier IDs for the next run", async () => {
    skylinkMock.mockRejectedValue(new Error("HTTP 500"));
    const previousNotams = ids("LLBG A0001/26");
    const result = await run({ previousNotams });
    expect(result.notamIds).toEqual(previousNotams);
    expect(result.notams).toMatchObject({ comparedIcaos: [], gone: [] });
    expect(result.hasChanges).toBeNull();
  });

  it("another source than before reports nothing gone and says so", async () => {
    const previousNotams = [{ icao: "LLBG", ids: ["LLBG A0002/26"], source: "Notamify" }];
    const { notams, notes } = await run({ previousNotams });
    expect(notams.gone).toEqual([]);
    expect(notams.newCount).toBe(1);
    expect(notes.join(" ")).toMatch(/another source than before/);
  });

  it("a FIR NOTAM is new when any location that returns it was compared", async () => {
    answer(notam("A0005/26", "LLLL"));
    const { notams } = await run({ icaos: ["LLHA", "LLBG"], previousNotams: ids() });
    expect(notams.comparedIcaos).toEqual(["LLBG"]);
    expect(notams.new).toMatchObject([{ id: "A0005/26", location: "LLLL" }]);
  });

  it("caps the list but not notamIds", async () => {
    answer(notam("A0001/26"), notam("A0002/26"), notam("A0003/26"));
    const { notams, notamIds, notes } = await run({ previousNotams: ids(), maxResults: 1 });
    expect(notams).toMatchObject({ newCount: 3, isTruncated: true });
    expect(notams.new).toHaveLength(1);
    expect(notamIds[0]?.ids).toHaveLength(3);
    expect(notes.join(" ")).toMatch(/first 1 of 3 new NOTAMs/);
  });

  it("moves new ones that can't match the flight to newDropped", async () => {
    const january = notam("A0002/26");
    const later = { ...january, effective: "202701100000", expiration: "202701102359" };
    later.raw = later.raw.replace("2612290000", "2701100000").replace("2612312359", "2701102359");
    answer(notam("A0001/26"), later);
    const { notams, changeCounts } = await run({
      previousNotams: ids(),
      flight: {
        airportIcaos: ["LLBG", "LGAV"],
        routePoints: [
          { latitude: 32, longitude: 34.9 },
          { latitude: 37.9, longitude: 23.9 },
        ],
        departureTimeUtc: "2026-12-29T16:00:00Z",
        arrivalTimeUtc: "2026-12-29T18:00:00Z",
        cruiseAltitudeFt: 36000,
      },
    });
    expect(notams.new).toMatchObject([{ id: "A0001/26", relevance: "airport_outage" }]);
    expect(notams.newDropped).toMatchObject([{ id: "A0002/26" }]);
    expect(changeCounts.newNotams).toBe(1);
  });
});

describe("missing and overdue reports", () => {
  const issues = async (metars: unknown[], tafs: unknown[]) => {
    stubFetch({
      ...quiet(),
      "/metar?": { status: 200, body: metars },
      "/taf?": thenAndNow(tafs, tafs),
    });
    return (await run()).reportIssues;
  };

  it("a METAR is overdue after 75 minutes, and missing when there is none", async () => {
    expect(await issues([metar("LLBG", "2026-12-29T10:45:00Z")], [OLD_TAF])).toEqual([]);
    expect(await issues([metar("LLBG", "2026-12-29T10:44:00Z")], [OLD_TAF])).toEqual([
      {
        icao: "LLBG",
        report: "METAR",
        status: "overdue",
        newestUtc: "2026-12-29T10:44:00.000Z",
        ageMin: 76,
        overdueAfterMin: 75,
      },
    ]);
    expect(await issues([], [OLD_TAF])).toMatchObject([{ report: "METAR", status: "missing" }]);
  });

  it("a short TAF is overdue after 4 hours, a long one after 7", async () => {
    const fresh = [metar("LLBG", "2026-12-29T11:50:00Z")];
    const short = taf({ raw: "TAF SHORT", issued: 7, validity: [8, 17] });
    const long = taf({ raw: "TAF LONG", issued: 7, validity: [8, 32] });
    expect(await issues(fresh, [short])).toMatchObject([
      { report: "TAF", status: "overdue", ageMin: 300, overdueAfterMin: 240 },
    ]);
    expect(await issues(fresh, [long])).toEqual([]);
  });
});
