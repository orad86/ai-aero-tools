import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HttpStatusError, withRetry } from "../../src/utils/retry";
import { fetchCurrentSigmets } from "../../src/utils/weather/sigmets";
import { fetchMetars } from "../../src/utils/weather/aviation-weather";

const status = (code: number, headers: Record<string, string> = {}) =>
  new HttpStatusError(`HTTP ${code}`, new Response(null, { status: code, headers }));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("withRetry", () => {
  it.each([
    ["a dropped connection", new TypeError("fetch failed")],
    ["a timeout", new DOMException("timed out", "TimeoutError")],
    ["HTTP 429", status(429)],
    ["HTTP 502", status(502)],
    ["HTTP 503", status(503)],
    ["HTTP 504", status(504)],
  ])("tries again after %s", async (_, error) => {
    const request = vi.fn().mockRejectedValueOnce(error).mockResolvedValue("data");
    const result = withRetry(request);
    await vi.runAllTimersAsync();
    expect(await result).toBe("data");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["HTTP 404", status(404)],
    ["HTTP 500", status(500)],
    ["unreadable data", new SyntaxError("Unexpected token")],
  ])("does not repeat %s", async (_, error) => {
    const request = vi.fn().mockRejectedValue(error);
    await expect(withRetry(request)).rejects.toBe(error);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("gives up after the second failure", async () => {
    const request = vi.fn().mockRejectedValue(status(503));
    const outcome = expect(withRetry(request)).rejects.toThrow("HTTP 503");
    await vi.runAllTimersAsync();
    await outcome;
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["2", 2_000],
    ["3600", 5_000],
    ["Tue, 29 Dec 2026 18:00:00 GMT", 1_000],
  ])("with Retry-After %s waits %i ms", async (retryAfter, delayMs) => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(status(429, { "retry-after": retryAfter }))
      .mockResolvedValue("data");
    const result = withRetry(request);
    await vi.advanceTimersByTimeAsync(delayMs - 1);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toBe("data");
  });

  it("does not repeat a request that already took over 20 s", async () => {
    const request = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30_000));
      throw new DOMException("timed out", "TimeoutError");
    });
    const outcome = expect(withRetry(request)).rejects.toThrow("timed out");
    await vi.runAllTimersAsync();
    await outcome;
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("aviationweather.gov requests", () => {
  it("survive one dropped connection each, with a fresh timeout", async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const seen = new Set<string>();
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      signals.push(init.signal);
      if (seen.has(url)) return Promise.resolve(Response.json([]));
      seen.add(url);
      return Promise.reject(new TypeError("fetch failed"));
    });
    const reports = Promise.all([fetchMetars("KSEA"), fetchCurrentSigmets()]);
    await vi.runAllTimersAsync();
    expect(await reports).toEqual([{ station: null, metars: [] }, []]);
    expect(signals).toHaveLength(6);
    expect(new Set(signals).size).toBe(6);
  });
});
