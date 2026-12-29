// Notamify client: request parameters, paging and failures, against its documented answer shape
// (https://skymerse.gitbook.io/notamify-api/active-notams-endpoint.md). No live key was available.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchNotamifyNotams, getNotams } from "../../src/utils/notam-api";

const fetchMock = vi.fn();
const saved = process.env.NOTAMIFY_API_KEY;

const rows = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => ({ notam_number: `A${String(from + index)}/26` }));
const page = (notams: unknown[], total_count?: number) =>
  new Response(JSON.stringify({ notams, ...(total_count === undefined ? {} : { total_count }) }));
const paramsOf = (call: number) => new URL(String(fetchMock.mock.calls[call]?.[0])).searchParams;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-29T12:00:00Z"), toFake: ["Date"] });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  process.env.NOTAMIFY_API_KEY = "test";
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (saved === undefined) delete process.env.NOTAMIFY_API_KEY;
  else process.env.NOTAMIFY_API_KEY = saved;
});

describe("fetchNotamifyNotams", () => {
  it("reads every page of a busy location", async () => {
    fetchMock
      .mockResolvedValueOnce(page(rows(30), 65))
      .mockResolvedValueOnce(page(rows(30, 30), 65))
      .mockResolvedValueOnce(page(rows(5, 60), 65));
    const answer = await fetchNotamifyNotams("ltac");
    expect(answer.notams).toHaveLength(65);
    expect(answer.feedProblem).toBeNull();
    expect(paramsOf(0).get("location")).toBe("LTAC");
    expect([0, 1, 2].map((call) => paramsOf(call).get("page"))).toEqual(["1", "2", "3"]);
  });

  it("without a total, stops at the first short page", async () => {
    fetchMock.mockResolvedValueOnce(page(rows(30))).mockResolvedValueOnce(page(rows(2, 30)));
    expect((await fetchNotamifyNotams("LTAC")).notams).toHaveLength(32);
  });

  it("stops after 10 pages and says the list is not complete", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(page(rows(30), 900)));
    const answer = await fetchNotamifyNotams("KZNY");
    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect(answer.feedProblem).toMatch(/more NOTAMs for KZNY than the 300 read/);
  });

  it("asks up to tomorrow by default, or to the end of the day given", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(page([])));
    await fetchNotamifyNotams("LLBG");
    await fetchNotamifyNotams("LLBG", Date.parse("2027-01-15T16:00:00Z"));
    expect(paramsOf(0).get("ends_at")).toBe("2026-12-31T00:00:00.000");
    expect(paramsOf(1).get("ends_at")).toBe("2027-01-16T00:00:00.000");
  });

  it("reads 404 as none and names other failures", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 404 }));
    expect(await getNotams("LLBG")).toEqual([]);
    fetchMock.mockResolvedValueOnce(new Response("", { status: 500 }));
    await expect(getNotams("LLBG")).rejects.toThrow("Notamify NOTAMs for LLBG failed");
    delete process.env.NOTAMIFY_API_KEY;
    await expect(getNotams("LLBG")).rejects.toThrow("NOTAMIFY_API_KEY is not set");
  });
});
