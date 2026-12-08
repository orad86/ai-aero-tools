// Streamable HTTP transport for the MCP server: POST /mcp (stateless), GET /health.
// Security defaults are described in docs/deployment.md.

import {
  createServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { createMcpServer, SERVER_NAME, SERVER_VERSION, type McpToolSet } from "./create-server";
import {
  applyCors,
  BodyTooLargeError,
  clientKey,
  hasValidToken,
  isAllowedHost,
  readJsonBody,
  sendError,
} from "./http-guards";
import type { HttpOptions } from "./http-options";
import { createRateLimiter, type RateLimiter } from "./rate-limit";
import { logger } from "../utils/logger";

export interface RunningHttpServer {
  server: HttpServer;
  /** e.g. http://127.0.0.1:3000/mcp */
  url: string;
  /** Stops accepting requests, lets in-flight ones finish (up to 10 s), then resolves. */
  close: () => Promise<void>;
}

interface Context {
  toolSet: McpToolSet;
  options: HttpOptions;
  limiter: RateLimiter;
}

function sendHealth(res: ServerResponse, toolSet: McpToolSet) {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      status: "ok",
      name: SERVER_NAME,
      version: SERVER_VERSION,
      tools: toolSet.tools.length,
    }),
  );
}

/** Runs one JSON-RPC request through a fresh server and transport (stateless mode). */
async function handleMcp(req: IncomingMessage, res: ServerResponse, ctx: Context) {
  let body: unknown;
  try {
    body = await readJsonBody(req, ctx.options.maxBodyBytes);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      const message = `Request body exceeds ${String(ctx.options.maxBodyBytes)} bytes.`;
      sendError(res, { status: 413, message, headers: { Connection: "close" } });
      return;
    }
    sendError(res, { status: 400, message: "Parse error: invalid JSON.", code: -32700 });
    return;
  }
  const server = createMcpServer(ctx.toolSet);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}

/** Checks that apply to /mcp, in order: rate limit, token, method. Returns false once it has responded. */
function passesMcpChecks(req: IncomingMessage, res: ServerResponse, ctx: Context): boolean {
  const key = clientKey(req, ctx.options.trustProxy);
  if (!ctx.limiter.allow(key)) {
    const retryAfter = String(ctx.limiter.retryAfterSeconds(key));
    sendError(res, {
      status: 429,
      message: "Too many requests.",
      headers: { "Retry-After": retryAfter },
    });
    return false;
  }
  if (ctx.options.authToken !== null && !hasValidToken(req, ctx.options.authToken)) {
    const headers = { "WWW-Authenticate": "Bearer" };
    sendError(res, { status: 401, message: "Missing or invalid bearer token.", headers });
    return false;
  }
  if (req.method !== "POST") {
    const message = "Use POST. This server is stateless and opens no SSE stream.";
    sendError(res, { status: 405, message, headers: { Allow: "POST" } });
    return false;
  }
  return true;
}

async function route(req: IncomingMessage, res: ServerResponse, ctx: Context) {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  // Health reveals only name, version and tool count; it skips the host check so container
  // health probes on 127.0.0.1 work whatever AERO_MCP_ALLOWED_HOSTS holds.
  if (path === "/health" && req.method === "GET") {
    sendHealth(res, ctx.toolSet);
    return;
  }
  if (!isAllowedHost(req, ctx.options.allowedHosts)) {
    sendError(res, { status: 403, message: "Host not allowed. Add it to AERO_MCP_ALLOWED_HOSTS." });
    return;
  }
  if (!applyCors(req, res, ctx.options)) {
    sendError(res, {
      status: 403,
      message: "Origin not allowed. Add it to AERO_MCP_CORS_ORIGINS.",
    });
    return;
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  if (path !== "/mcp") {
    sendError(res, { status: 404, message: "Not found. The MCP endpoint is POST /mcp." });
    return;
  }
  if (passesMcpChecks(req, res, ctx)) await handleMcp(req, res, ctx);
}

function closer(server: HttpServer): () => Promise<void> {
  return () =>
    new Promise((resolve) => {
      const force = setTimeout(() => {
        server.closeAllConnections();
      }, 10_000);
      server.close(() => {
        clearTimeout(force);
        resolve();
      });
      server.closeIdleConnections();
    });
}

/** Starts the HTTP server and resolves once it is listening. */
export async function startHttpServer(
  toolSet: McpToolSet,
  options: HttpOptions,
): Promise<RunningHttpServer> {
  const ctx: Context = { toolSet, options, limiter: createRateLimiter(options.rateLimitPerMinute) };
  const server = createServer((req, res) => {
    route(req, res, ctx).catch((error: unknown) => {
      logger.error("mcp.http.error", { module: "mcp-http" }, error);
      if (!res.headersSent) sendError(res, { status: 500, message: "Internal error." });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host, resolve);
  });
  const { port } = server.address() as AddressInfo;
  const host = options.host.includes(":") ? `[${options.host}]` : options.host;
  return { server, url: `http://${host}:${String(port)}/mcp`, close: closer(server) };
}
