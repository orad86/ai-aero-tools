import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// DNS is mocked so tests never touch the network. By default every hostname
// resolves to a public documentation address; tests override per case.
const { lookupMock } = vi.hoisted(() => ({ lookupMock: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: lookupMock }));

import { isBlockedAddress, safeFetch, safeFetchBuffer } from "../../src/utils/safe-fetch";

const PUBLIC_ADDRESS = [{ address: "93.184.216.34", family: 4 }];

beforeEach(() => {
  lookupMock.mockReset();
  lookupMock.mockResolvedValue(PUBLIC_ADDRESS);
});

function redirectResponse(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location } });
}

describe("safeFetch", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    // Mock global fetch
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // ---- URL validation ----
  describe("URL validation", () => {
    it("rejects invalid URLs", async () => {
      await expect(safeFetch("not-a-url")).rejects.toThrow("Invalid URL");
    });

    it("rejects empty string", async () => {
      await expect(safeFetch("")).rejects.toThrow("Invalid URL");
    });

    it("rejects non-http protocols (ftp)", async () => {
      await expect(safeFetch("ftp://example.com/file")).rejects.toThrow(
        "Unsupported protocol: ftp:",
      );
    });

    it("rejects file:// protocol", async () => {
      await expect(safeFetch("file:///etc/passwd")).rejects.toThrow("Unsupported protocol: file:");
    });

    it("rejects javascript: protocol", async () => {
      // new URL("javascript:alert(1)") is valid but protocol should be blocked
      await expect(safeFetch("javascript:alert(1)")).rejects.toThrow("Unsupported protocol");
    });

    it("accepts http URLs", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      const resp = await safeFetch("http://example.com");
      expect(resp).toBe(mockResponse);
    });

    it("accepts https URLs", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      const resp = await safeFetch("https://example.com");
      expect(resp).toBe(mockResponse);
    });
  });

  // ---- Private IP blocking ----
  describe("private IP blocking", () => {
    it("blocks 127.0.0.1 (loopback)", async () => {
      await expect(safeFetch("http://127.0.0.1/api")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("blocks 127.0.0.53", async () => {
      await expect(safeFetch("http://127.0.0.53")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("blocks 10.x.x.x (Class A)", async () => {
      await expect(safeFetch("http://10.0.0.1")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("blocks 169.254.x.x (link-local / AWS metadata)", async () => {
      await expect(safeFetch("http://169.254.169.254/latest/meta-data")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("blocks 192.168.x.x (Class C)", async () => {
      await expect(safeFetch("http://192.168.1.1")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("blocks 172.16-31.x.x (Class B)", async () => {
      await expect(safeFetch("http://172.16.0.1")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("blocks localhost", async () => {
      await expect(safeFetch("http://localhost:3000")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("blocks metadata.google.internal", async () => {
      await expect(safeFetch("http://metadata.google.internal")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("blocks .local domains", async () => {
      await expect(safeFetch("http://myhost.local")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("blocks .internal domains", async () => {
      await expect(safeFetch("http://service.internal")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("allows private IPs when allowPrivateIPs is true", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      const resp = await safeFetch("http://127.0.0.1", {
        allowPrivateIPs: true,
      });
      expect(resp).toBe(mockResponse);
    });
  });

  // ---- Bypass attempts ----
  describe("bypass attempts", () => {
    it.each([
      ["IPv6 loopback in brackets", "http://[::1]/"],
      ["IPv4-mapped IPv6 loopback", "http://[::ffff:127.0.0.1]/"],
      ["IPv6 unique local", "http://[fd00::1]/"],
      ["carrier-grade NAT range", "http://100.64.0.1/"],
      ["decimal IPv4 loopback", "http://2130706433/"],
      ["hex IPv4 loopback", "http://0x7f.0.0.1/"],
      ["unspecified address", "http://0.0.0.0/"],
      ["subdomain of localhost", "http://app.localhost/"],
    ])("blocks %s", async (_label, url) => {
      await expect(safeFetch(url)).rejects.toThrow("Access to private/internal address denied");
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it("blocks a public-looking hostname that resolves to a private address", async () => {
      lookupMock.mockResolvedValue([{ address: "10.1.2.3", family: 4 }]);
      await expect(safeFetch("http://127.0.0.1.nip.io/")).rejects.toThrow("resolves to 10.1.2.3");
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it("blocks when any one of several resolved addresses is private", async () => {
      lookupMock.mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
        { address: "::1", family: 6 },
      ]);
      await expect(safeFetch("https://dual.example.com/")).rejects.toThrow(
        "Access to private/internal address denied",
      );
    });

    it("re-validates redirect targets and blocks a redirect to a private address", async () => {
      vi.mocked(globalThis.fetch).mockResolvedValueOnce(
        redirectResponse("http://169.254.169.254/latest/meta-data"),
      );
      await expect(safeFetch("https://example.com/chart.png")).rejects.toThrow(
        "Access to private/internal address denied: 169.254.169.254",
      );
      expect(globalThis.fetch).toHaveBeenCalledOnce();
    });

    it("applies the domain allowlist to redirect targets", async () => {
      vi.mocked(globalThis.fetch).mockResolvedValueOnce(redirectResponse("https://evil.com/x"));
      await expect(
        safeFetch("https://example.com/", { allowedDomains: ["example.com"] }),
      ).rejects.toThrow("Domain not allowed: evil.com");
    });

    it("blocks a redirect to a non-http protocol", async () => {
      vi.mocked(globalThis.fetch).mockResolvedValueOnce(redirectResponse("file:///etc/passwd"));
      await expect(safeFetch("https://example.com/")).rejects.toThrow("Unsupported protocol");
    });
  });

  // ---- Redirects ----
  describe("redirects", () => {
    it("follows a relative redirect to a public URL", async () => {
      const finalResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch)
        .mockResolvedValueOnce(redirectResponse("/moved", 301))
        .mockResolvedValueOnce(finalResponse);

      const response = await safeFetch("https://example.com/original");

      expect(response).toBe(finalResponse);
      expect(vi.mocked(globalThis.fetch).mock.calls[1]?.[0]).toBe("https://example.com/moved");
    });

    it("always asks fetch not to follow redirects by itself", async () => {
      vi.mocked(globalThis.fetch).mockResolvedValue(new Response("ok", { status: 200 }));
      await safeFetch("https://example.com/", { fetchOptions: { redirect: "follow" } });
      expect(vi.mocked(globalThis.fetch).mock.calls[0]?.[1]).toMatchObject({
        redirect: "manual",
      });
    });

    it("gives up after too many redirects", async () => {
      vi.mocked(globalThis.fetch).mockImplementation(async () =>
        redirectResponse("https://example.com/loop"),
      );
      await expect(safeFetch("https://example.com/loop")).rejects.toThrow("Too many redirects");
      expect(globalThis.fetch).toHaveBeenCalledTimes(6);
    });

    it("returns a 3xx response that has no Location header as-is", async () => {
      const notModified = new Response(null, { status: 304 });
      vi.mocked(globalThis.fetch).mockResolvedValue(notModified);
      expect(await safeFetch("https://example.com/")).toBe(notModified);
    });
  });

  // ---- Domain allowlist ----
  describe("domain allowlist", () => {
    it("allows requests to domains on the allowlist", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      const resp = await safeFetch("https://api.example.com/data", {
        allowedDomains: ["example.com"],
      });
      expect(resp).toBe(mockResponse);
    });

    it("allows exact domain match", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      const resp = await safeFetch("https://example.com/path", {
        allowedDomains: ["example.com"],
      });
      expect(resp).toBe(mockResponse);
    });

    it("rejects domains not on the allowlist", async () => {
      await expect(
        safeFetch("https://evil.com/data", {
          allowedDomains: ["example.com", "trusted.org"],
        }),
      ).rejects.toThrow("Domain not allowed: evil.com");
    });

    it("does not restrict domains when allowlist is empty", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      const resp = await safeFetch("https://any-domain.com", {
        allowedDomains: [],
      });
      expect(resp).toBe(mockResponse);
    });

    it("does not restrict domains when allowlist is undefined", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      const resp = await safeFetch("https://any-domain.com");
      expect(resp).toBe(mockResponse);
    });
  });

  // ---- Timeout ----
  describe("timeout", () => {
    it("passes timeout via AbortSignal.timeout to fetch", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      await safeFetch("https://example.com", { timeoutMs: 5000 });

      expect(globalThis.fetch).toHaveBeenCalledOnce();
      const callArgs = vi.mocked(globalThis.fetch).mock.calls[0];
      expect(callArgs[1]).toHaveProperty("signal");
    });

    it("uses default 30s timeout when not specified", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      await safeFetch("https://example.com");

      expect(globalThis.fetch).toHaveBeenCalledOnce();
      const callArgs = vi.mocked(globalThis.fetch).mock.calls[0];
      expect(callArgs[1]).toHaveProperty("signal");
    });
  });

  // ---- Response size limits ----
  describe("response size limits", () => {
    it("rejects responses exceeding Content-Length limit", async () => {
      const headers = new Headers({ "content-length": "100000000" }); // 100MB
      const mockResponse = new Response("", { status: 200, headers });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      await expect(
        safeFetch("https://example.com/large-file", {
          maxResponseBytes: 1024, // 1KB limit
        }),
      ).rejects.toThrow("Response too large");
    });

    it("allows responses within Content-Length limit", async () => {
      const headers = new Headers({ "content-length": "500" });
      const mockResponse = new Response("ok", { status: 200, headers });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      const resp = await safeFetch("https://example.com", {
        maxResponseBytes: 1024,
      });
      expect(resp).toBe(mockResponse);
    });

    it("does not reject when Content-Length header is absent", async () => {
      const mockResponse = new Response("ok", { status: 200 });
      vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

      const resp = await safeFetch("https://example.com", {
        maxResponseBytes: 1024,
      });
      expect(resp).toBe(mockResponse);
    });
  });
});

describe("safeFetchBuffer", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("returns buffer and content type on success", async () => {
    const body = "hello world";
    const headers = new Headers({ "content-type": "text/plain" });
    const mockResponse = new Response(body, { status: 200, headers });
    vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

    const result = await safeFetchBuffer("https://example.com/file.txt");
    expect(result.buffer).toBeInstanceOf(Buffer);
    expect(result.buffer.toString()).toBe("hello world");
    expect(result.contentType).toBe("text/plain");
  });

  it("defaults content type to application/octet-stream when no content-type header", async () => {
    // Create a response with explicitly no content-type header
    const mockResponse = new Response(null, {
      status: 200,
      headers: {},
    });
    // Override headers.get to return null for content-type
    vi.spyOn(mockResponse.headers, "get").mockImplementation((name: string) =>
      name.toLowerCase() === "content-length" ? null : null,
    );
    vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

    const result = await safeFetchBuffer("https://example.com/file");
    expect(result.contentType).toBe("application/octet-stream");
  });

  it("throws on non-ok HTTP status", async () => {
    const mockResponse = new Response("not found", {
      status: 404,
      statusText: "Not Found",
    });
    vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

    await expect(safeFetchBuffer("https://example.com/missing")).rejects.toThrow(
      "HTTP 404 Not Found",
    );
  });

  it("throws when body exceeds maxResponseBytes", async () => {
    const largeBody = "x".repeat(2000);
    const mockResponse = new Response(largeBody, { status: 200 });
    vi.mocked(globalThis.fetch).mockResolvedValue(mockResponse);

    await expect(
      safeFetchBuffer("https://example.com/big", { maxResponseBytes: 100 }),
    ).rejects.toThrow("Response body too large");
  });

  it("stops reading a body without Content-Length once it exceeds the limit", async () => {
    let chunksPulled = 0;
    const endlessBody = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled++;
        controller.enqueue(new Uint8Array(64));
      },
    });
    vi.mocked(globalThis.fetch).mockResolvedValue(new Response(endlessBody, { status: 200 }));

    await expect(
      safeFetchBuffer("https://example.com/stream", { maxResponseBytes: 200 }),
    ).rejects.toThrow("Response body too large");
    expect(chunksPulled).toBeLessThan(10);
  });

  it("propagates SSRF errors from safeFetch", async () => {
    await expect(safeFetchBuffer("http://127.0.0.1/secret")).rejects.toThrow(
      "Access to private/internal address denied",
    );
  });
});

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1",
    "10.0.0.1",
    "172.31.255.255",
    "192.168.0.1",
    "169.254.169.254",
    "100.127.255.255",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "fe80::1",
    "fc00::1",
    "::ffff:7f00:1",
    "64:ff9b::a00:1",
  ])("blocks %s", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(["8.8.8.8", "93.184.216.34", "172.32.0.1", "100.128.0.1", "2001:4860:4860::8888"])(
    "allows %s",
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );

  it("returns false for something that is not an IP address", () => {
    expect(isBlockedAddress("example.com")).toBe(false);
  });
});
