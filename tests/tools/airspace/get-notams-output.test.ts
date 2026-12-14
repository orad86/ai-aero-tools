// get_notams output control: categories, activeAt, maxResults, compact, and the whole-set counts.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { skylinkMock } = vi.hoisted(() => ({ skylinkMock: vi.fn() }));
vi.mock("../../../src/utils/notam-api", () => ({
  NOTAMIFY_HOST: "api.notamify.com",
  getNotams: vi.fn(),
}));
vi.mock("../../../src/utils/notam/skylink", () => ({
  SKYLINK_HOST: "data.skylinkapi.com",
  SKYLINK_KEY_ENV: "SKYLINK_NOTAM_API_KEY",
  fetchSkylinkNotams: skylinkMock,
}));

import { getNotamsTool } from "../../../src/tools/airspace/get-notams";

/** A SkyLink row with a Q-line, as data.skylinkapi.com/v3.1 returns it. */
function row(id: string, qcode: string, effective: string, expiration: string, body: string) {
  const end = expiration === "PERM" ? "PERM" : expiration.slice(2, 12);
  return {
    raw: `${id} NOTAMN\nQ) LHCC/${qcode}/IV/NBO/A/000/999/4726N01915E005\nA) LHBP B) ${effective.slice(2, 12)} C) ${end}\nE) ${body}`,
    notam_id: id,
    location: "LHBP",
    effective,
    expiration,
    body,
    q_code: qcode,
  };
}

const LONG_BODY = `TWY B CLSD DUE TO WIP. ${"FOLLOW MARSHALLER INSTRUCTIONS. ".repeat(10)}`;
const ROWS = [
  row("A0004/26", "QKKKK", "202612010000", "202612312359", "CHECKLIST"),
  row("A0003/26", "QMXLC", "202612100600", "202612201800", LONG_BODY),
  row("A0002/26", "QANLT", "202608061630", "PERM", "ATS RTE L851 AVBL H24"),
  row("A0001/26", "QMRLC", "202612150600", "202612151800", "RWY 13L/31R CLSD"),
];

const saved = process.env.SKYLINK_NOTAM_API_KEY;
beforeEach(() => {
  skylinkMock.mockReset();
  skylinkMock.mockResolvedValue(ROWS);
  process.env.SKYLINK_NOTAM_API_KEY = "test";
});
afterEach(() => {
  if (saved === undefined) delete process.env.SKYLINK_NOTAM_API_KEY;
  else process.env.SKYLINK_NOTAM_API_KEY = saved;
});

async function ok(args: Record<string, unknown>) {
  const result = await getNotamsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

const ids = (notams: { id: string }[]) => notams.map((notam) => notam.id);
const ALL_COUNTS = { critical: 1, operational: 2, informational: 1 };

describe("get_notams output control", () => {
  it("by default returns every NOTAM in source order, each with its category", async () => {
    const data = await ok({ icao: "LHBP" });
    expect(ids(data.notams)).toEqual(["A0004/26", "A0003/26", "A0002/26", "A0001/26"]);
    expect(data.notams.map((notam) => notam.category)).toEqual([
      "informational",
      "operational",
      "operational",
      "critical",
    ]);
    expect(data).toMatchObject({
      count: 4,
      totalCount: 4,
      countsByCategory: ALL_COUNTS,
      isTruncated: false,
      notes: [],
    });
    expect(data.notams[1]).toHaveProperty("geo");
  });

  it("keeps only the categories asked for, with counts of the whole set", async () => {
    const data = await ok({ icao: "LHBP", categories: ["critical", "operational"] });
    expect(ids(data.notams)).toEqual(["A0003/26", "A0002/26", "A0001/26"]);
    expect(data).toMatchObject({ count: 3, totalCount: 4, countsByCategory: ALL_COUNTS });
    expect(data.notes.join(" ")).toMatch(/3 of 4 NOTAMs match categories critical, operational/);
  });

  it("caps the list critical first, then by start time, and flags the truncation", async () => {
    const data = await ok({ icao: "LHBP", maxResults: 2 });
    expect(ids(data.notams)).toEqual(["A0001/26", "A0002/26"]);
    expect(data).toMatchObject({ count: 2, totalCount: 4, isTruncated: true });
    expect(data.notes.join(" ")).toMatch(/first 2 of 4/);
  });

  it("keeps a permanent NOTAM in force and drops one not yet started (activeAt)", async () => {
    const data = await ok({ icao: "LHBP", activeAt: "2026-12-14T09:00:00Z" });
    expect(ids(data.notams)).toEqual(["A0004/26", "A0003/26", "A0002/26"]);
    expect(data.notes.join(" ")).toMatch(/in force at 2026-12-14T09:00:00Z/);
    const later = await ok({ icao: "LHBP", activeAt: "2026-12-15T07:00:00+00:00" });
    expect(ids(later.notams)).toContain("A0001/26");
  });

  it("compact drops geo and cuts long text", async () => {
    const data = await ok({ icao: "LHBP", compact: true });
    const taxiway = data.notams.find((notam) => notam.id === "A0003/26")!;
    expect(taxiway).not.toHaveProperty("geo");
    expect(taxiway).toMatchObject({
      isTextTruncated: true,
      qcode: "QMXLC",
      category: "operational",
    });
    expect(taxiway.text).toHaveLength(201);
    expect(data.notams.find((notam) => notam.id === "A0004/26")).toMatchObject({
      isTextTruncated: false,
    });
    expect(data.notes.join(" ")).toMatch(/Compact/);
  });

  it("rejects an empty category list, an unknown category, a bad time and a zero cap", async () => {
    for (const args of [
      { categories: [] },
      { categories: ["urgent"] },
      { activeAt: "tomorrow" },
      { maxResults: 0 },
    ]) {
      const result = await getNotamsTool.execute({ icao: "LHBP", ...args });
      expect(result.success).toBe(false);
    }
    expect(skylinkMock).not.toHaveBeenCalled();
  });
});
