import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  clearNotamScraperState,
  decodeNotamsOnlinePayload,
  scrapeNotamsFromBigorre,
  toScrapedNotam,
} from "../../src/utils/notam/notam-scraper";

// Pre-encoded fixture: base64( xor( JSON, "NotamViewer@1.0.0-OZ_2026!#" ) )
// Generated from a synthetic payload — see test below for shape.
const VALID_FIXTURE =
  "NU0HFA41DBYER0g0Q1tVAhJBIDk+RlldWAMZbDsxMjl0RUcUCgcuRQwKHxwPITUrU11BFBt4NU0dBU9sSyRHVUJxHhwGDBwPIS8yUFVAFBsBD19EUVx5W1NVSVAsXk1RWllCIXhlEGR3ZXUBYk0ABBUiS19VJEJwAR8fHAYNARULc318ak9yZ08gJD4CRjQ6Nz4DHmdmAX5vAHUeEh8CBhEMd1ZNTl1mWVU5VUJwAR51HgAYEzQeGxBmc3J3bi1dQV9gWVBHU0NyAR4QbRkNfWxvBwAEBxQTfjMaJER2OzIuRUJ0HhwCDnNhHB59HhJbVUBMAwoHEgwxDEdNRzNwAR4BAQIbbxQQZnF/eH1NH0ZUNSgFPUomKCAMcgF5eB9jDRVwcxAdBhETYVZNWEJmWVVHK0JwAR4AawAdegYxcxkSYmRwGk82SE1kX1VCVURxAx4ADnMEb2hpAgUCABAWfl8oDyh/STcgPFJwBQECHBBuAwkbEBwQRVVCPBswABkzS19VVUdvARgfHAAfeXpuAAACFA0BKwEQJQwiDEdNR0J1Hh4GAQIdfWx/AwUCBgMPbBsNEQh0U0c+Rw8dTA==";

describe("decodeNotamsOnlinePayload", () => {
  it("decodes a valid base64+XOR body into the expected payload", () => {
    const payload = decodeNotamsOnlinePayload(VALID_FIXTURE);
    expect(payload.success).toBe(true);
    expect(payload.notams).toHaveLength(1);
    expect(payload.notams?.[0].id).toBe("A0001/26");
    expect(payload.notams?.[0].icaoMessage).toContain("RWY 04/22 CLSD");
  });

  it("throws when body is empty", () => {
    expect(() => decodeNotamsOnlinePayload("")).toThrow(/empty body/i);
  });

  it("throws when JSON parse fails (vendor key/format change)", () => {
    expect(() => decodeNotamsOnlinePayload("not-base64-or-bad-key")).toThrow(
      /JSON-parse|key\/format/i,
    );
  });

  it("throws when payload.error is true", () => {
    // Synthesize a body with success:false / error:true.
    const key = "NotamViewer@1.0.0-OZ_2026!#";
    const json = JSON.stringify({ error: true, message: "rate limited" });
    let xored = "";
    for (let i = 0; i < json.length; i++) {
      xored += String.fromCharCode(json.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    }
    const encoded = Buffer.from(xored, "binary").toString("base64");
    expect(() => decodeNotamsOnlinePayload(encoded)).toThrow(/rate limited/);
  });

  it("throws when success is not true", () => {
    const key = "NotamViewer@1.0.0-OZ_2026!#";
    const json = JSON.stringify({ notams: [] });
    let xored = "";
    for (let i = 0; i < json.length; i++) {
      xored += String.fromCharCode(json.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    }
    const encoded = Buffer.from(xored, "binary").toString("base64");
    expect(() => decodeNotamsOnlinePayload(encoded)).toThrow(/success=true/);
  });
});

describe("toScrapedNotam", () => {
  it("prefers ICAO message B)/C) timestamps over display dates", () => {
    const out = toScrapedNotam({
      id: "A0001/26",
      icaoMessage:
        "A0001/26 NOTAMN\nQ) TEST/QMRLC/IV/NBO/A /000/999/0000N00000E005\nA) TEST B) 2605061200 C) 2605061500\nE) RWY 04/22 CLSD",
      startDate: "05/06/2026 1200",
      endDate: "05/06/2026 1500",
      type: "I",
    });
    expect(out.effectiveStart).toBe("2026-05-06T12:00:00Z");
    expect(out.effectiveEnd).toBe("2026-05-06T15:00:00Z");
    expect(out.category).toBe("runway");
    expect(out.id).toBe("A0001/26");
  });

  it("returns PERM literal for permanent NOTAMs", () => {
    const out = toScrapedNotam({
      id: "A0002/26",
      icaoMessage: "A0002/26 NOTAMR\nA) TEST B) 2605040942 C) PERM\nE) test",
    });
    expect(out.effectiveStart).toBe("2026-05-04T09:42:00Z");
    expect(out.effectiveEnd).toBe("PERM");
  });

  it("falls back to MM/DD/YYYY display when no ICAO message is present", () => {
    const out = toScrapedNotam({
      id: "A0003/26",
      text: "no icao message",
      startDate: "05/06/2026 0900",
      endDate: "05/06/2026 1200",
    });
    expect(out.effectiveStart).toBe("2026-05-06T09:00:00Z");
    expect(out.effectiveEnd).toBe("2026-05-06T12:00:00Z");
  });

  it("derives type from id first letter when type is missing", () => {
    const out = toScrapedNotam({ id: "C0042/26", text: "" });
    expect(out.type).toBe("C");
  });
});

describe("scrapeNotamsFromBigorre — client etiquette", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearNotamScraperState();
    globalThis.fetch = vi.fn(async () => new Response(VALID_FIXTURE, { status: 200 }));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
  });

  it("identifies itself honestly and sends no Referer", async () => {
    await scrapeNotamsFromBigorre("LLBG");

    const init = vi.mocked(globalThis.fetch).mock.calls[0]?.[1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers["User-Agent"]).toMatch(
      /^ai-aero-tools\/\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)? \(\+https:\/\/github\.com\//,
    );
    expect(headers["User-Agent"]).not.toMatch(/Mozilla/);
    expect(headers).not.toHaveProperty("Referer");
  });

  it("serves a repeat request for the same ICAO from the cache", async () => {
    const first = await scrapeNotamsFromBigorre("LLBG");
    const second = await scrapeNotamsFromBigorre("llbg");

    expect(second).toEqual(first);
    expect(globalThis.fetch).toHaveBeenCalledOnce();
  });

  it("waits at least one second between requests to notams.online", async () => {
    vi.useFakeTimers();
    await scrapeNotamsFromBigorre("LLBG");

    const secondRequest = scrapeNotamsFromBigorre("LCLK");
    await vi.advanceTimersByTimeAsync(900);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(200);
    await secondRequest;
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });
});
