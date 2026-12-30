import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

import { createTools } from "../../src/tools";
import { startHttpServer, type RunningHttpServer } from "../../src/server/http";
import { httpOptionsFrom, type HttpOptions } from "../../src/server/http-options";
import { sha256 } from "../../src/server/token-store";

const TOKEN = "test-token-0123456789abcdef";

let running: RunningHttpServer | undefined;
afterEach(async () => {
  await running?.close();
  running = undefined;
});

async function start(overrides: Partial<HttpOptions> = {}): Promise<RunningHttpServer> {
  const options = {
    ...httpOptionsFrom({ port: "0" }, { AERO_MCP_AUTH_TOKEN: TOKEN }),
    ...overrides,
  };
  running = await startHttpServer(createTools(), options);
  return running;
}

interface RawResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** A plain node:http request, so tests can set any header (including Host). */
function raw(
  url: string,
  init: { method?: string; path?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<RawResponse> {
  const target = new URL(init.path ?? "/mcp", url);
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      target,
      { method: init.method ?? "POST", headers: init.headers },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => (body += chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on("error", reject);
    req.end(init.body);
  });
}

const auth = { Authorization: `Bearer ${TOKEN}` };
const listRequest = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
const mcpHeaders = {
  "Content-Type": "application/json",
  Accept: "application/json, text/event-stream",
};

describe("HTTP MCP server", () => {
  it("serves tools/list and tools/call to an MCP client with the token", async () => {
    const server = await start();
    const client = new Client({ name: "test", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: auth } }),
    );

    const { tools } = await client.listTools();
    expect(tools).toHaveLength(58);

    const result = await client.callTool({
      name: "calculate_e6b",
      arguments: {
        calculation: "wind_correction",
        trueCourseDeg: 90,
        tasKt: 120,
        windDirectionDeg: 360,
        windSpeedKt: 20,
      },
    });
    expect(result.isError).toBeFalsy();
    const [content] = result.content as { type: string; text: string }[];
    expect(JSON.parse(content?.text ?? "{}")).toMatchObject({ groundSpeedKt: 118 });
    await client.close();
  });

  it("returns 401 without a token and with a wrong one", async () => {
    const { url } = await start();
    const missing = await raw(url, { headers: mcpHeaders, body: listRequest });
    expect(missing.status).toBe(401);
    expect(missing.headers["www-authenticate"]).toBe("Bearer");

    const wrong = await raw(url, {
      headers: { ...mcpHeaders, Authorization: "Bearer wrong" },
      body: listRequest,
    });
    expect(wrong.status).toBe(401);
  });

  it("answers GET /health without a token", async () => {
    const { url } = await start();
    const health = await raw(url, { method: "GET", path: "/health" });
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body)).toMatchObject({
      status: "ok",
      name: "ai-aero-tools",
      tools: 58,
    });
  });

  it("rejects a Host header outside the allowlist (DNS rebinding)", async () => {
    const { url } = await start();
    const rebound = await raw(url, {
      headers: { ...mcpHeaders, ...auth, Host: "evil.example.com" },
      body: listRequest,
    });
    expect(rebound.status).toBe(403);
    const health = await raw(url, {
      method: "GET",
      path: "/health",
      headers: { Host: "evil.example" },
    });
    expect(health.status).toBe(200); // /health skips the host check so container probes work
  });

  it("returns 429 with Retry-After once a client passes the rate limit", async () => {
    const { url } = await start({ rateLimitPerMinute: 2 });
    const send = () => raw(url, { headers: mcpHeaders, body: listRequest });
    expect((await send()).status).toBe(401);
    expect((await send()).status).toBe(401);
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("refuses a body over the cap with 413, and invalid JSON with a JSON-RPC parse error", async () => {
    const { url } = await start({ maxBodyBytes: 100 });
    const big = await raw(url, { headers: { ...mcpHeaders, ...auth }, body: "x".repeat(500) });
    expect(big.status).toBe(413);

    const bad = await raw(url, { headers: { ...mcpHeaders, ...auth }, body: "{not json" });
    expect(bad.status).toBe(400);
    expect(JSON.parse(bad.body)).toMatchObject({ error: { code: -32700 } });
  });

  it("allows only POST on /mcp and 404s other paths", async () => {
    const { url } = await start();
    const get = await raw(url, { method: "GET", headers: auth });
    expect(get.status).toBe(405);
    expect(get.headers.allow).toBe("POST");
    expect((await raw(url, { method: "GET", path: "/other" })).status).toBe(404);
  });

  it("keeps CORS off unless an origin is configured", async () => {
    const off = await start();
    const blocked = await raw(off.url, {
      headers: { ...mcpHeaders, ...auth, Origin: "https://app.example.com" },
      body: listRequest,
    });
    expect(blocked.status).toBe(403);
    await off.close();
    running = undefined;

    const on = await start({ corsOrigins: ["https://app.example.com"] });
    const preflight = await raw(on.url, {
      method: "OPTIONS",
      headers: { Origin: "https://app.example.com" },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe("https://app.example.com");
    expect(preflight.headers["access-control-allow-headers"]).toContain("Authorization");
    expect(preflight.headers["access-control-allow-headers"]).toContain("Mcp-Method");
  });

  it("runs without a token only when authToken is null (--no-auth)", async () => {
    const { url } = await start({ authToken: null });
    const response = await raw(url, { headers: mcpHeaders, body: listRequest });
    expect(response.status).toBe(200);
    expect(response.body).toContain("calculate_e6b");
  });
});

describe("HTTP MCP server with per-caller tokens", () => {
  const DANA = "dana-token-0123456789abcdef"; // gitleaks:allow (test token)
  const EREZ = "erez-token-0123456789abcdef"; // gitleaks:allow (test token)
  let dir: string | undefined;
  afterEach(() => {
    vi.restoreAllMocks();
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  function hashesFile(): string {
    dir = mkdtempSync(join(tmpdir(), "aero-http-tokens-"));
    const path = join(dir, "token-hashes.json");
    const hashes = { dana: sha256(DANA).toString("hex"), erez: sha256(EREZ).toString("hex") };
    writeFileSync(path, JSON.stringify(hashes));
    return path;
  }

  const as = (token: string) => ({ ...mcpHeaders, Authorization: `Bearer ${token}` });

  it("accepts each caller's token and logs the caller's label with the request", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { url } = await start({ authToken: null, tokenHashesFile: hashesFile() });
    expect((await raw(url, { headers: as(DANA), body: listRequest })).status).toBe(200);
    expect((await raw(url, { headers: as(TOKEN), body: listRequest })).status).toBe(401);
    const lines = log.mock.calls.map(([line]) => String(line));
    expect(
      lines.some((line) => line.includes('"mcp.request"') && line.includes('"caller":"dana"')),
    ).toBe(true);
  });

  it("limits each caller separately once the per-token limit is set", async () => {
    const { url } = await start({
      authToken: null,
      tokenHashesFile: hashesFile(),
      tokenRateLimitPerMinute: 1,
    });
    expect((await raw(url, { headers: as(DANA), body: listRequest })).status).toBe(200);
    const limited = await raw(url, { headers: as(DANA), body: listRequest });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
    expect((await raw(url, { headers: as(EREZ), body: listRequest })).status).toBe(200);
  });
});
