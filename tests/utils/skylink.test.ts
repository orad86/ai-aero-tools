import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearSkylinkCache,
  fetchSkylinkNotams,
  SKYLINK_MIN_GAP_MS,
} from "../../src/utils/notam/skylink";

const saved = process.env.SKYLINK_NOTAM_API_KEY;
const fetchMock = vi.fn();

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  clearSkylinkCache();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  process.env.SKYLINK_NOTAM_API_KEY = "test-key";
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (saved === undefined) delete process.env.SKYLINK_NOTAM_API_KEY;
  else process.env.SKYLINK_NOTAM_API_KEY = saved;
});

describe("SkyLink NOTAM client", () => {
  it("calls the v3.1 endpoint with the key in x-api-key and caches the answer", async () => {
    fetchMock.mockResolvedValue(
      answer(200, {
        icao: "LLBG",
        notams: [{ raw: "A0701/26 NOTAMN", location: "LLBG" }],
        total: 1,
      }),
    );
    const first = await fetchSkylinkNotams("LLBG");
    const second = await fetchSkylinkNotams("LLBG");
    expect(first).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://data.skylinkapi.com/v3.1/notams/LLBG?include_future=true");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
  });

  it("does not read an empty list as no NOTAMs: an unknown code gets the same", async () => {
    fetchMock.mockResolvedValue(answer(200, { notams: [], total: 0, source_status: "no_notams" }));
    const { notams, feedProblem } = await fetchSkylinkNotams("LLHZ");
    expect(notams).toEqual([]);
    expect(feedProblem).toMatch(/returned nothing for LLHZ.*ask for the FIR too/);
  });

  it("reports a stale or unavailable feed and does not cache that answer", async () => {
    for (const source_status of ["stale", "unavailable"]) {
      clearSkylinkCache();
      fetchMock.mockResolvedValueOnce(
        answer(200, { notams: [], source_status, feed_last_message: "2026-12-29T01:00:00Z" }),
      );
      fetchMock.mockResolvedValueOnce(
        answer(200, { notams: [{ raw: "A0701/26 NOTAMN" }], source_status: "ok" }),
      );
      const first = await fetchSkylinkNotams("LLBG");
      expect(first.feedProblem).toMatch(new RegExp(`${source_status} .*2026-12-29T01:00:00Z`));
      expect((await fetchSkylinkNotams("LLBG")).feedProblem).toBeNull();
    }
  });

  it("explains a rejected key, a plan without NOTAMs and the quota", async () => {
    for (const [status, pattern] of [
      [401, /rejected the API key/],
      [403, /plan does not include NOTAMs/],
      [429, /rate limit or quota/],
      [502, /HTTP 502/],
    ] as const) {
      clearSkylinkCache();
      fetchMock.mockResolvedValueOnce(answer(status, { code: "x" }));
      if (status >= 429) fetchMock.mockResolvedValueOnce(answer(status, { code: "x" })); // retried once
      await expect(fetchSkylinkNotams("LLBG")).rejects.toThrow(pattern);
    }
  });

  it("starts requests at least 550 ms apart (2 per second) and retries a 429 once", async () => {
    const starts: number[] = [];
    fetchMock.mockImplementation((url: string) => {
      starts.push(Date.now());
      return Promise.resolve(
        url.includes("/LCLK?") && starts.length === 2
          ? answer(429, { error_msg: "Rate limit exceeded" })
          : answer(200, { notams: [] }),
      );
    });
    vi.useFakeTimers();
    const pending = Promise.all(["LLBG", "LCLK", "LGAV"].map((icao) => fetchSkylinkNotams(icao)));
    await vi.advanceTimersByTimeAsync(3 * SKYLINK_MIN_GAP_MS);
    const answers = await pending;
    vi.useRealTimers();
    expect(answers.map(({ notams }) => notams)).toEqual([[], [], []]);
    expect(starts).toHaveLength(4); // LCLK twice
    const gaps = starts.slice(1).map((start, index) => start - (starts[index] ?? 0));
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(SKYLINK_MIN_GAP_MS);
  });

  it("asks once more after a dropped connection or a timeout, also while the body arrives", async () => {
    const timeout = () =>
      new DOMException("The operation was aborted due to timeout", "TimeoutError");
    const cutOff = answer(200, {});
    vi.spyOn(cutOff, "json").mockRejectedValue(timeout());
    fetchMock
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(answer(200, { notams: [] }))
      .mockResolvedValueOnce(cutOff)
      .mockResolvedValueOnce(answer(200, { notams: [] }));
    expect((await fetchSkylinkNotams("LGAV")).notams).toEqual([]);
    expect((await fetchSkylinkNotams("LCLK")).notams).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("names SkyLink when the second try fails too", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    await expect(fetchSkylinkNotams("LGAV")).rejects.toThrow(/SkyLink unreachable: .*fetch failed/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fails without the key and never calls the API", async () => {
    delete process.env.SKYLINK_NOTAM_API_KEY;
    await expect(fetchSkylinkNotams("LLBG")).rejects.toThrow(/SKYLINK_NOTAM_API_KEY is not set/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
