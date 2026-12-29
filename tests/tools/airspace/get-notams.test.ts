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

const ICAO_TEXT =
  "A1234/26 NOTAMN\nQ) LLLL/QMRLC/IV/NBO/A/000/999/3200N03453E005\nA) LLBG B) 2612070600 C) 2612081800 EST\nE) RWY 12/30 CLSD";
const FIR_TEXT =
  "A0622/26 NOTAMN\nQ) LLLL/QANLT/I /NBO/E /120/600/3217N03423E018\nA) LLLL B) 2608061630 C) PERM\nE) ATS RTE W13 AVBL H24";

/** A SkyLink row, as data.skylinkapi.com/v3.1 returns it. */
const skylink = (overrides: Record<string, unknown> = {}) => ({
  raw: ICAO_TEXT,
  notam_id: "A1234/2026",
  location: "LLBG",
  effective: "202612070600",
  expiration: "202612081800EST",
  body: "RWY 12/30 CLSD",
  q_code: "QMRLC",
  ...overrides,
});

/** Either client's answer; a healthy feed unless a problem is given. */
const feed = (notams: unknown[], feedProblem: string | null = null) => ({ notams, feedProblem });
const STALE = "SkyLink reports its NOTAM feed as stale";
/** LLBG closed one evening next month, as SkyLink returned it with include_future=true. */
const FUTURE = {
  raw: "A0740/26 NOTAMN\nQ) LLLL/QFALC/IV/NBO/A /000/999/3201N03453E005\nA) LLBG B) 2701151600 C) 2701152100\nD) 1600-1800\n1900-2100\nE) AD CLSD DUE WIP.",
  notam_id: "A740/2027",
  effective: "202701151600",
  expiration: "202701152100",
  body: "AD CLSD DUE WIP.",
  q_code: "QFALC",
};

const notamify = (overrides: Record<string, unknown> = {}) => ({
  notam_number: "A1234/26",
  icao_code: "LLBG",
  location: "LLBG",
  qcode: "QMRLC",
  is_permanent: false,
  is_estimated: true,
  starts_at: "2026-12-07T06:00:00",
  ends_at: "2026-12-08T18:00:00",
  message: "RWY 12/30 CLSD",
  icao_message: ICAO_TEXT,
  interpretation: { excerpt: "Runway 12/30 closed" },
  geo: null,
  ...overrides,
});

const KEYS = ["SKYLINK_NOTAM_API_KEY", "NOTAMIFY_API_KEY"] as const;
const saved = KEYS.map((key) => process.env[key]);
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-07T12:00:00Z"), toFake: ["Date"] });
  notamifyMock.mockReset();
  skylinkMock.mockReset();
  for (const key of KEYS) delete process.env[key];
});
afterEach(() => {
  vi.useRealTimers();
  KEYS.forEach((key, i) => {
    const value = saved[i];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  });
});

async function ok(args: Record<string, unknown>) {
  const result = await getNotamsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("get_notams", () => {
  it("uses SkyLink, in the shared NOTAM shape", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    skylinkMock.mockResolvedValue(feed([skylink()]));
    const data = await ok({ icao: "llbg" });
    expect(skylinkMock).toHaveBeenCalledWith("LLBG");
    expect(notamifyMock).not.toHaveBeenCalled();
    expect(data).toMatchObject({ icao: "LLBG", source: "SkyLink", count: 1, notes: [] });
    expect(data.notams[0]).toMatchObject({
      id: "A1234/26",
      location: "LLBG",
      qcode: "QMRLC",
      startUtc: "2026-12-07T06:00:00Z",
      endUtc: "2026-12-08T18:00:00Z",
      isPermanent: false,
      isEndEstimated: true,
      isUpcoming: false,
      schedule: null,
      text: ICAO_TEXT,
      summary: null,
    });
    expect(data.notams[0]!.geo!.radiusNm).toBe(5);
  });

  it("reads PERM as no end, and names the FIR NOTAMs returned with an airport", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    skylinkMock.mockResolvedValue(
      feed([
        skylink(),
        skylink({
          raw: FIR_TEXT,
          notam_id: "A622/2026",
          location: "LLLL",
          effective: "202608061630",
          expiration: "PERM",
          q_code: "QANLT",
        }),
      ]),
    );
    const data = await ok({ icao: "LLBG" });
    expect(data.notams[1]).toMatchObject({ id: "A0622/26", isPermanent: true, endUtc: null });
    expect(data.notes.join(" ")).toMatch(/1 of these is filed for LLLL/);
  });

  it("marks a NOTAM that has not started, gives its D) schedule and says so in the notes", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    skylinkMock.mockResolvedValue(feed([skylink(), skylink(FUTURE)]));
    const data = await ok({ icao: "LLBG" });
    expect(data.notams.map((notam) => notam.isUpcoming)).toEqual([false, true]);
    expect(data.notams[1]).toMatchObject({
      startUtc: "2027-01-15T16:00:00Z",
      schedule: "1600-1800 1900-2100",
    });
    expect(data.notes.join(" ")).toMatch(/1 of these is not in force yet/);
  });

  it("does not take a list inside the E) text for a D) schedule", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    const raw =
      "A0001/26 NOTAMN\nA) EGLL B) 2612010000 C) 2612312359\nE) STANDS CLSD: A) 201 B) 202 C) 203 D) 204 E) 205";
    skylinkMock.mockResolvedValue(feed([skylink({ raw })]));
    expect((await ok({ icao: "EGLL" })).notams[0]).toMatchObject({ schedule: null });
  });

  it("flags NOTAMs from a stale feed and keeps them", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    process.env.NOTAMIFY_API_KEY = "test";
    skylinkMock.mockResolvedValue(feed([skylink()], STALE));
    const data = await ok({ icao: "LLBG" });
    expect(notamifyMock).not.toHaveBeenCalled();
    expect(data).toMatchObject({ source: "SkyLink", count: 1, isPossiblyIncomplete: true });
    expect(data.notes.join(" ")).toMatch(/feed as stale: NOTAMs may be missing/);
  });

  it("asks the other source when a stale feed has none, and says how far ahead it looks", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    process.env.NOTAMIFY_API_KEY = "test";
    skylinkMock.mockResolvedValue(feed([], STALE));
    notamifyMock.mockResolvedValue(feed([notamify()]));
    const data = await ok({ icao: "LLBG" });
    expect(data).toMatchObject({ source: "Notamify", count: 1, isPossiblyIncomplete: false });
    expect(data.notes.join(" ")).toMatch(/feed as stale.*today and tomorrow only/);
  });

  it("never reads an empty stale feed as no NOTAMs when nothing else answers", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    skylinkMock.mockResolvedValue(feed([], STALE));
    expect(await ok({ icao: "LLBG" })).toMatchObject({ count: 0, isPossiblyIncomplete: true });
    process.env.NOTAMIFY_API_KEY = "test";
    notamifyMock.mockRejectedValue(new Error("Notamify answered HTTP 500"));
    const data = await ok({ icao: "LLBG" });
    expect(data).toMatchObject({ source: "SkyLink", count: 0, isPossiblyIncomplete: true });
    expect(data.notes.join(" ")).toMatch(/Notamify failed too \(Notamify answered HTTP 500\)/);
  });

  it("keeps SkyLink's id and reads the location from the text for a US domestic NOTAM", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    const raw = "04/127 NOTAMN\nA) KJFK B) 2604072139 C) 2708312300\nE) JFK TWY E CL LGT NOT STD";
    skylinkMock.mockResolvedValue(
      feed([
        skylink({
          raw,
          notam_id: "04/127",
          location: null,
          q_code: null,
          expiration: "202708312300",
        }),
      ]),
    );
    const data = await ok({ icao: "KJFK" });
    expect(data.notams[0]).toMatchObject({
      id: "04/127",
      location: "KJFK",
      qcode: null,
      isEndEstimated: false,
      geo: null,
    });
  });

  it("uses Notamify when only its key is set", async () => {
    process.env.NOTAMIFY_API_KEY = "test";
    notamifyMock.mockResolvedValue(feed([notamify()]));
    const data = await ok({ icao: "LLBG" });
    expect(skylinkMock).not.toHaveBeenCalled();
    expect(data.source).toBe("Notamify");
    expect(data.notams[0]).toMatchObject({
      startUtc: "2026-12-07T06:00:00Z",
      endUtc: "2026-12-08T18:00:00Z",
      isEndEstimated: true,
      summary: "Runway 12/30 closed",
    });
  });

  it("tries the preferred source first when both keys are set", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    process.env.NOTAMIFY_API_KEY = "test";
    notamifyMock.mockResolvedValue(feed([notamify()]));
    const data = await ok({ icao: "LLBG", preferredSource: "notamify" });
    expect(skylinkMock).not.toHaveBeenCalled();
    expect(data.source).toBe("Notamify");
  });

  it("falls back to the other source and flags an empty fallback as possibly incomplete", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    process.env.NOTAMIFY_API_KEY = "test";
    skylinkMock.mockRejectedValue(new Error("SkyLink answered HTTP 502"));
    notamifyMock.mockResolvedValue(feed([]));
    const data = await ok({ icao: "LLBG" });
    expect(data.source).toBe("Notamify");
    expect(data.isPossiblyIncomplete).toBe(true);
    expect(data.notes.join(" ")).toMatch(/HTTP 502/);
  });

  it("does not flag an empty answer from a source that reports no problem", async () => {
    process.env.NOTAMIFY_API_KEY = "test";
    notamifyMock.mockResolvedValue(feed([]));
    const data = await ok({ icao: "LLBG" });
    expect(data).toMatchObject({ count: 0, isPossiblyIncomplete: false });
  });

  it("fails with the reason when the only configured source fails", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    skylinkMock.mockRejectedValue(new Error("SkyLink rejected the API key (HTTP 401)"));
    const result = await getNotamsTool.execute({ icao: "LLBG" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/SkyLink.*HTTP 401/);
    expect(notamifyMock).not.toHaveBeenCalled();
  });

  it("fails with both reasons when neither source answers", async () => {
    process.env.SKYLINK_NOTAM_API_KEY = "test";
    process.env.NOTAMIFY_API_KEY = "test";
    skylinkMock.mockRejectedValue(new Error("SkyLink answered HTTP 502"));
    notamifyMock.mockRejectedValue(new Error("Notamify answered HTTP 500"));
    const result = await getNotamsTool.execute({ icao: "LLBG" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatch(/HTTP 502/);
      expect(result.error).toMatch(/HTTP 500/);
    }
  });

  it("names both keys when no source is configured", async () => {
    const result = await getNotamsTool.execute({ icao: "LLBG" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatch(/SKYLINK_NOTAM_API_KEY/);
      expect(result.error).toMatch(/NOTAMIFY_API_KEY/);
    }
    expect(skylinkMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid code and an unknown source", async () => {
    expect((await getNotamsTool.execute({ icao: "LL" })).success).toBe(false);
    for (const preferredSource of ["faa", "notams_online"]) {
      expect((await getNotamsTool.execute({ icao: "LLBG", preferredSource })).success).toBe(false);
    }
  });
});
