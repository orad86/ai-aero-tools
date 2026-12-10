import { describe, expect, it } from "vitest";

import { httpOptionsFrom } from "../../src/server/http-options";
import { clientKey, hasValidToken, hostName } from "../../src/server/http-guards";
import { createRateLimiter } from "../../src/server/rate-limit";
import type { IncomingMessage } from "node:http";

const TOKEN = { AERO_MCP_AUTH_TOKEN: "0123456789abcdef" }; // gitleaks:allow (test token)

describe("httpOptionsFrom", () => {
  it("refuses to start without a token, and accepts --no-auth", () => {
    expect(() => httpOptionsFrom({}, {})).toThrow(/AERO_MCP_AUTH_TOKEN is not set.*--no-auth/s);
    expect(httpOptionsFrom({ noAuth: true }, {}).authToken).toBeNull();
  });

  it("accepts a token hashes file instead of, or as well as, the single token", () => {
    const fileOnly = httpOptionsFrom({}, { AERO_MCP_TOKEN_HASHES_FILE: " /run/hashes.json " });
    expect(fileOnly).toMatchObject({ authToken: null, tokenHashesFile: "/run/hashes.json" });
    const both = httpOptionsFrom({}, { ...TOKEN, AERO_MCP_TOKEN_HASHES_FILE: "/run/hashes.json" });
    expect(both).toMatchObject({ authToken: TOKEN.AERO_MCP_AUTH_TOKEN });
    expect(() => httpOptionsFrom({}, { AERO_MCP_AUTH_TOKEN: " " })).toThrow(/not set/);
    expect(httpOptionsFrom({ noAuth: true }, TOKEN)).toMatchObject({
      authToken: null,
      tokenHashesFile: null,
    });
  });

  it("reads the per-token rate limit, off by default", () => {
    expect(httpOptionsFrom({}, { ...TOKEN, AERO_MCP_TOKEN_RATE_LIMIT: "30" })).toMatchObject({
      tokenRateLimitPerMinute: 30,
    });
    expect(() => httpOptionsFrom({}, { ...TOKEN, AERO_MCP_TOKEN_RATE_LIMIT: "x" })).toThrow(
      /AERO_MCP_TOKEN_RATE_LIMIT/,
    );
  });

  it("rejects a short token", () => {
    expect(() => httpOptionsFrom({}, { AERO_MCP_AUTH_TOKEN: "short" })).toThrow(/at least 16/);
  });

  it("defaults to 127.0.0.1:3000, loopback host names, 60 requests a minute, CORS off, 1 MB", () => {
    expect(httpOptionsFrom({}, TOKEN)).toEqual({
      port: 3000,
      host: "127.0.0.1",
      authToken: "0123456789abcdef", // gitleaks:allow (test token)
      tokenHashesFile: null,
      allowedHosts: ["localhost", "127.0.0.1", "::1", "[::1]"],
      rateLimitPerMinute: 60,
      tokenRateLimitPerMinute: 0,
      corsOrigins: [],
      trustProxy: false,
      maxBodyBytes: 1024 * 1024,
    });
  });

  it("allows any host when bound to all interfaces, unless AERO_MCP_ALLOWED_HOSTS is set", () => {
    expect(httpOptionsFrom({}, { ...TOKEN, HOST: "0.0.0.0" }).allowedHosts).toEqual([]);
    const pinned = httpOptionsFrom(
      { host: "0.0.0.0" },
      { ...TOKEN, AERO_MCP_ALLOWED_HOSTS: "Aero.Example.com, localhost" },
    );
    expect(pinned.allowedHosts).toEqual(["aero.example.com", "localhost"]);
  });

  it("flags win over environment variables, and bad numbers fail with the variable name", () => {
    expect(httpOptionsFrom({ port: "8080" }, { ...TOKEN, PORT: "9000" }).port).toBe(8080);
    expect(() => httpOptionsFrom({}, { ...TOKEN, PORT: "abc" })).toThrow(/PORT must be an integer/);
    expect(() => httpOptionsFrom({}, { ...TOKEN, AERO_MCP_RATE_LIMIT: "-1" })).toThrow(
      /AERO_MCP_RATE_LIMIT/,
    );
  });

  it("reads CORS origins and the proxy flag", () => {
    const options = httpOptionsFrom(
      {},
      {
        ...TOKEN,
        AERO_MCP_CORS_ORIGINS: "https://a.example, https://b.example",
        AERO_MCP_TRUST_PROXY: "1",
      },
    );
    expect(options.corsOrigins).toEqual(["https://a.example", "https://b.example"]);
    expect(options.trustProxy).toBe(true);
  });
});

const fakeRequest = (headers: Record<string, string>, remoteAddress = "10.0.0.1") =>
  ({ headers, socket: { remoteAddress } }) as unknown as IncomingMessage;

describe("request guards", () => {
  it("compares bearer tokens of any length without throwing", () => {
    expect(
      hasValidToken(fakeRequest({ authorization: "Bearer 0123456789abcdef" }), "0123456789abcdef"),
    ).toBe(true);
    expect(
      hasValidToken(fakeRequest({ authorization: "bearer 0123456789abcdef" }), "0123456789abcdef"),
    ).toBe(true);
    expect(hasValidToken(fakeRequest({ authorization: "Bearer x" }), "0123456789abcdef")).toBe(
      false,
    );
    expect(hasValidToken(fakeRequest({ authorization: "Basic abc" }), "0123456789abcdef")).toBe(
      false,
    );
    expect(hasValidToken(fakeRequest({}), "0123456789abcdef")).toBe(false);
  });

  it("reads a bearer token padded with spaces, and a long run of spaces quickly", () => {
    expect(
      hasValidToken(
        fakeRequest({ authorization: "Bearer   0123456789abcdef  " }),
        "0123456789abcdef",
      ),
    ).toBe(true);
    const started = Date.now();
    const padded = `Bearer ${" ".repeat(15_000)}x`;
    expect(hasValidToken(fakeRequest({ authorization: padded }), "x")).toBe(true);
    expect(hasValidToken(fakeRequest({ authorization: `Bearer${" ".repeat(15_000)}` }), "x")).toBe(
      false,
    );
    expect(Date.now() - started).toBeLessThan(100);
  });

  it("strips the port from the Host header, including bracketed IPv6", () => {
    expect(hostName(fakeRequest({ host: "LOCALHOST:3000" }))).toBe("localhost");
    expect(hostName(fakeRequest({ host: "[::1]:3000" }))).toBe("[::1]");
  });

  it("uses X-Forwarded-For only when the proxy is trusted", () => {
    const req = fakeRequest({ "x-forwarded-for": "203.0.113.7, 10.0.0.2" });
    expect(clientKey(req, true)).toBe("203.0.113.7");
    expect(clientKey(req, false)).toBe("10.0.0.1");
  });
});

describe("rate limiter", () => {
  it("allows the limit per minute per key, then resets with the next window", () => {
    const limiter = createRateLimiter(2);
    expect([limiter.allow("a", 0), limiter.allow("a", 1), limiter.allow("a", 2)]).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.allow("b", 3)).toBe(true);
    expect(limiter.retryAfterSeconds("a", 30_000)).toBe(30);
    expect(limiter.allow("a", 60_001)).toBe(true);
  });

  it("is off at 0", () => {
    const limiter = createRateLimiter(0);
    expect(Array.from({ length: 100 }, () => limiter.allow("a")).every(Boolean)).toBe(true);
  });
});
