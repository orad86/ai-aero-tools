import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearSkylinkCache, fetchSkylinkNotams } from "../../src/utils/notam/skylink";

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
    expect(url).toBe("https://data.skylinkapi.com/v3.1/notams/LLBG");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
  });

  it("treats an empty list as an answer", async () => {
    fetchMock.mockResolvedValue(answer(200, { icao: "ZZZZ", notams: [], total: 0 }));
    expect(await fetchSkylinkNotams("ZZZZ")).toEqual([]);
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
      await expect(fetchSkylinkNotams("LLBG")).rejects.toThrow(pattern);
    }
  });

  it("fails without the key and never calls the API", async () => {
    delete process.env.SKYLINK_NOTAM_API_KEY;
    await expect(fetchSkylinkNotams("LLBG")).rejects.toThrow(/SKYLINK_NOTAM_API_KEY is not set/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
