import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { notamifyMock, scraperMock } = vi.hoisted(() => ({
  notamifyMock: vi.fn(),
  scraperMock: vi.fn(),
}));
vi.mock("../../../src/utils/notam-api", () => ({
  NOTAMIFY_HOST: "api.notamify.com",
  getNotams: notamifyMock,
}));
vi.mock("../../../src/utils/notam/notam-scraper", () => ({
  scrapeNotamsFromBigorre: scraperMock,
}));

import { getNotamsTool } from "../../../src/tools/airspace/get-notams";

const ICAO_TEXT =
  "A1234/26 NOTAMN\nQ) LLLL/QMRLC/IV/NBO/A/000/999/3200N03453E005\nA) LLBG B) 2612070600 C) 2612081800 EST\nE) RWY 12/30 CLSD";

const scraped = (overrides: Record<string, unknown> = {}) => ({
  id: "A1234/26",
  type: "A",
  effectiveStart: "2026-12-07T06:00:00Z",
  effectiveEnd: "2026-12-08T18:00:00Z",
  text: ICAO_TEXT,
  category: "runway",
  geo: null,
  ...overrides,
});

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

const savedKey = process.env.NOTAMIFY_API_KEY;
beforeEach(() => {
  notamifyMock.mockReset();
  scraperMock.mockReset();
  delete process.env.NOTAMIFY_API_KEY;
});
afterEach(() => {
  if (savedKey === undefined) delete process.env.NOTAMIFY_API_KEY;
  else process.env.NOTAMIFY_API_KEY = savedKey;
});

async function ok(args: Record<string, unknown>) {
  const result = await getNotamsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("get_notams", () => {
  it("uses notams.online without a Notamify key, in the shared NOTAM shape", async () => {
    scraperMock.mockResolvedValue([scraped()]);
    const data = await ok({ icao: "llbg" });
    expect(scraperMock).toHaveBeenCalledWith("LLBG");
    expect(notamifyMock).not.toHaveBeenCalled();
    expect(data).toMatchObject({ icao: "LLBG", source: "notams.online", count: 1 });
    expect(data.notams[0]).toEqual({
      id: "A1234/26",
      location: "LLBG",
      qcode: "QMRLC",
      startUtc: "2026-12-07T06:00:00Z",
      endUtc: "2026-12-08T18:00:00Z",
      isPermanent: false,
      isEndEstimated: true,
      text: ICAO_TEXT,
      summary: null,
      geo: null,
    });
  });

  it("uses Notamify first when its key is set", async () => {
    process.env.NOTAMIFY_API_KEY = "test";
    notamifyMock.mockResolvedValue([notamify()]);
    const data = await ok({ icao: "LLBG" });
    expect(scraperMock).not.toHaveBeenCalled();
    expect(data.source).toBe("Notamify");
    expect(data.notams[0]).toMatchObject({
      startUtc: "2026-12-07T06:00:00Z",
      endUtc: "2026-12-08T18:00:00Z",
      isEndEstimated: true,
      summary: "Runway 12/30 closed",
    });
  });

  it("reads permanent NOTAMs as having no end", async () => {
    scraperMock.mockResolvedValue([scraped({ effectiveEnd: "PERM" })]);
    const data = await ok({ icao: "LLBG", preferredSource: "notams_online" });
    expect(data.notams[0]).toMatchObject({ isPermanent: true, endUtc: null });
  });

  it("falls back to the other source and flags an empty fallback as possibly incomplete", async () => {
    process.env.NOTAMIFY_API_KEY = "test";
    notamifyMock.mockRejectedValue(new Error("Notamify answered HTTP 500"));
    scraperMock.mockResolvedValue([]);
    const data = await ok({ icao: "LLBG" });
    expect(data.source).toBe("notams.online");
    expect(data.isPossiblyIncomplete).toBe(true);
    expect(data.notes.join(" ")).toMatch(/HTTP 500/);
  });

  it("does not flag an empty answer from the first source", async () => {
    scraperMock.mockResolvedValue([]);
    const data = await ok({ icao: "LLBG" });
    expect(data).toMatchObject({ count: 0, isPossiblyIncomplete: false });
  });

  it("fails with both reasons when neither source answers", async () => {
    scraperMock.mockRejectedValue(new Error("HTTP 502"));
    notamifyMock.mockRejectedValue(new Error("NOTAMIFY_API_KEY is not set"));
    const result = await getNotamsTool.execute({ icao: "LLBG" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatch(/HTTP 502/);
      expect(result.error).toMatch(/NOTAMIFY_API_KEY/);
    }
  });

  it("rejects an invalid code and an unknown source", async () => {
    expect((await getNotamsTool.execute({ icao: "LL" })).success).toBe(false);
    expect((await getNotamsTool.execute({ icao: "LLBG", preferredSource: "faa" })).success).toBe(
      false,
    );
  });
});
