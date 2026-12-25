import { afterEach, expect, it, vi } from "vitest";

import { fetchJson } from "../../bench/live-sources";

afterEach(() => {
  vi.unstubAllGlobals();
});

const URL = "https://example.test/data";

it("retries a dropped connection and an error status", async () => {
  const fetchMock = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(new Response("[1]"));
  vi.stubGlobal("fetch", fetchMock);
  expect(await fetchJson(URL, 0)).toEqual([1]);
});

it("gives up after three attempts, naming the status", async () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response("", { status: 503 })));
  vi.stubGlobal("fetch", fetchMock);
  await expect(fetchJson(URL, 0)).rejects.toThrow("example.test answered HTTP 503");
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
