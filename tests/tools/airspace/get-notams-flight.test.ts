// get_notams with a flight: what is kept, what is dropped, and what the notes claim.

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

import { getNotamsTool } from "../../../src/tools/airspace/get-notams";

interface Row {
  id: string;
  location: string;
  /** Q-line from the Q-code on, without the FIR. */
  q: string;
  /** B) and C), YYMMDDHHMM. */
  times: [string, string];
  body: string;
  schedule?: string;
}

/** A SkyLink row, as data.skylinkapi.com/v3.1 returns it. */
function row({ id, location, q, times: [from, to], body, schedule }: Row) {
  const hours = schedule ? `D) ${schedule}\n` : "";
  return {
    raw: `${id} NOTAMN\nQ) LLLL/${q}\nA) ${location} B) ${from} C) ${to}\n${hours}E) ${body}`,
    notam_id: id,
    location,
    effective: `20${from}`,
    expiration: `20${to}`,
    body,
    q_code: q.slice(0, 5),
  };
}

const ALL_DAY: [string, string] = ["2612300000", "2612302359"];
const ROWS = [
  row({
    id: "A0001/26",
    location: "LLHA",
    q: "QMXLC/IV/M/A/000/999/3249N03503E005",
    times: ALL_DAY,
    body: "TWY B CLSD",
  }),
  row({
    id: "A0002/26",
    location: "LLLL",
    q: "QWULW/IV/BO/W/000/020/3230N03455E003",
    times: ALL_DAY,
    body: "UNMANNED ACFT",
    schedule: "SR-SS",
  }),
  row({
    id: "A0003/26",
    location: "LLLL",
    q: "QRDCA/IV/BO/W/000/050/3235N03455E005",
    times: ALL_DAY,
    body: "DANGER AREA ACT",
  }),
  row({
    id: "A0004/26",
    location: "LLHA",
    q: "QMRLC/IV/NBO/A/000/999/3249N03503E005",
    times: ALL_DAY,
    body: "RWY 16/34 CLSD",
  }),
  row({
    id: "A0005/26",
    location: "LLLL",
    q: "QWMLW/IV/BO/W/000/400/3030N03440E010",
    times: ALL_DAY,
    body: "GUN FIRING IN THE NEGEV",
  }),
  row({
    id: "A0006/26",
    location: "LLLL",
    q: "QARLC/IV/BO/E/120/600/3230N03455E010",
    times: ALL_DAY,
    body: "ATS RTE CLSD",
  }),
  row({
    id: "A0007/26",
    location: "LLHA",
    q: "QFALC/IV/NBO/A/000/999/3249N03503E005",
    times: ["2701151600", "2701152100"],
    body: "AD CLSD DUE WIP",
  }),
];

/** Herzliya to Haifa, VFR at 1,500 ft. */
const FLIGHT = {
  airportIcaos: ["LLHZ", "LLHA"],
  routePoints: [
    { latitude: 32.18, longitude: 34.835 },
    { latitude: 32.81, longitude: 35.043 },
  ],
  departureTimeUtc: "2026-12-30T08:00:00Z",
  arrivalTimeUtc: "2026-12-30T08:40:00Z",
  cruiseAltitudeFt: 1500,
};

const KEYS = ["SKYLINK_NOTAM_API_KEY", "NOTAMIFY_API_KEY"] as const;
const saved = KEYS.map((key) => process.env[key]);
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-29T12:00:00Z"), toFake: ["Date"] });
  skylinkMock.mockReset();
  skylinkMock.mockResolvedValue({ notams: ROWS, feedProblem: null });
  notamifyMock.mockReset();
  for (const key of KEYS) delete process.env[key];
  process.env.SKYLINK_NOTAM_API_KEY = "test";
});
afterEach(() => {
  vi.useRealTimers();
  KEYS.forEach((key, index) => {
    const value = saved[index];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  });
});

async function ok(args: Record<string, unknown>) {
  const result = await getNotamsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}
const ids = (notams: { id: string }[]) => notams.map((notam) => notam.id);

describe("get_notams with a flight", () => {
  it("returns the most relevant first and lists the rest with a reason", async () => {
    const data = await ok({ icao: "LLHA", flight: FLIGHT });
    expect(data.notams.map(({ id, relevance }) => [id, relevance])).toEqual([
      ["A0004/26", "airport_outage"],
      ["A0003/26", "affects_route"],
      ["A0002/26", "not_ruled_out"],
      ["A0001/26", "other"],
    ]);
    expect(data.dropped).toEqual([
      {
        id: "A0005/26",
        location: "LLLL",
        category: "operational",
        reason: expect.stringMatching(/^Position: /) as string,
      },
      {
        id: "A0006/26",
        location: "LLLL",
        category: "operational",
        reason: expect.stringMatching(/^Level: /) as string,
      },
      {
        id: "A0007/26",
        location: "LLHA",
        category: "critical",
        reason: expect.stringMatching(/^Starts /) as string,
      },
    ]);
    expect(data.countsByRelevance).toEqual({
      airport_outage: 1,
      affects_route: 1,
      not_ruled_out: 1,
      other: 1,
    });
    expect(data).toMatchObject({ count: 4, totalCount: 7 });
  });

  it("puts every NOTAM once in notams or dropped", async () => {
    const data = await ok({ icao: "LLHA", flight: FLIGHT });
    const all = [...ids(data.notams), ...ids(data.dropped ?? [])].sort();
    expect(all).toEqual(ROWS.map((notam) => notam.notam_id));
  });

  it("states the margins, the doubts and that one location is not the whole route", async () => {
    const notes = (await ok({ icao: "LLHA", flight: FLIGHT })).notes.join("\n");
    expect(notes).toMatch(/4 of 7 NOTAMs kept, 3 listed in dropped/);
    expect(notes).toMatch(/1 could not be ruled out/);
    expect(notes).toMatch(/covers only what the source returned for LLHA, not the whole route/);
    expect(notes).toMatch(/not a published rule.*25 NM.*2000 ft.*60 min.*150 NM/);
  });

  it("filters by flight before categories, maxResults and compact", async () => {
    const data = await ok({
      icao: "LLHA",
      flight: FLIGHT,
      categories: ["operational"],
      maxResults: 2,
      compact: true,
    });
    expect(ids(data.notams)).toEqual(["A0003/26", "A0002/26"]);
    expect(data.notams[0]).not.toHaveProperty("geo");
    expect(data.isTruncated).toBe(true);
    expect(data.dropped).toHaveLength(3);
    expect(data.notes.join("\n")).toMatch(/first 2 of 3 \(most relevant first\)/);
  });

  it("counts the airport asked for as the flight's, even when it is not listed", async () => {
    const flight = { ...FLIGHT, airportIcaos: ["LLHZ"] };
    const data = await ok({ icao: "LLHA", flight });
    expect(data.notams[0]).toMatchObject({ id: "A0004/26", relevance: "airport_outage" });
    expect(data.notes.join("\n")).toMatch(/LLHA is treated as one of the flight's airports/);
  });

  it("names an airport with no known position", async () => {
    const flight = { ...FLIGHT, airportIcaos: ["LLHZ", "LLHA", "ZZZZ"] };
    expect((await ok({ icao: "LLHA", flight })).notes.join("\n")).toMatch(/No position for ZZZZ/);
  });

  it("asks Notamify for NOTAMs up to the end of the flight", async () => {
    delete process.env.SKYLINK_NOTAM_API_KEY;
    process.env.NOTAMIFY_API_KEY = "test";
    notamifyMock.mockResolvedValue({ notams: [], feedProblem: null });
    const data = await ok({ icao: "LLHA", flight: FLIGHT });
    const untilMs = Number(notamifyMock.mock.calls[0]?.[1]);
    expect(untilMs).toBeGreaterThanOrEqual(Date.parse("2026-12-30T09:40:00Z"));
    expect(data.notes.join("\n")).toMatch(/up to the end of the flight only/);
  });

  it("leaves the output alone without a flight", async () => {
    const data = await ok({ icao: "LLHA" });
    expect(data).not.toHaveProperty("dropped");
    expect(data).not.toHaveProperty("countsByRelevance");
    expect(data.notams[0]).not.toHaveProperty("relevance");
    expect(data.count).toBe(7);
  });

  it("rejects an arrival before departure, a two-week flight and a single route point", async () => {
    const bad = [
      { arrivalTimeUtc: "2026-12-30T07:00:00Z" },
      { arrivalTimeUtc: "2027-01-13T08:00:00Z" },
      { routePoints: [{ latitude: 32, longitude: 34 }] },
    ];
    for (const change of bad) {
      const result = await getNotamsTool.execute({
        icao: "LLHA",
        flight: { ...FLIGHT, ...change },
      });
      expect(result.success).toBe(false);
    }
  });
});
