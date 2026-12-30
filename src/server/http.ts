// Streamable HTTP transport for the MCP server: POST /mcp (stateless), GET /health.
// Security defaults are described in docs/deployment.md.

import {
  createServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";

import {
  createMcpHandler,
  isLegacyRequest,
  type McpHttpHandler,
  type McpServer,
} from "@modelcontextprotocol/server";
import {
  NodeStreamableHTTPServerTransport,
  toNodeHandler,
  toWebRequest,
} from "@modelcontextprotocol/node";

import { mcpServerFactory, SERVER_NAME, SERVER_VERSION, type McpToolSet } from "./create-server";
import {
  applyCors,
  bearerToken,
  BodyTooLargeError,
  clientKey,
  isAllowedHost,
  readJsonBody,
  sendError,
} from "./http-guards";
import type { HttpOptions } from "./http-options";
import { createRateLimiter, type RateLimiter } from "./rate-limit";
import { createTokenStore, type TokenStore } from "./token-store";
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
  /** Builds the server for one request. */
  createServer: () => McpServer;
  /** Answers requests of protocol revision 2026-07-28 and later. */
  modern: McpHttpHandler;
  /** Per client IP, before the token check. */
  limiter: RateLimiter;
  /** Per token label, after the token check. */
  tokenLimiter: RateLimiter;
  /** null with --no-auth. */
  tokens: TokenStore | null;
}

/** Label logged for requests to a server running with --no-auth. */
const NO_AUTH_LABEL = "anonymous";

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

function logMcpError(error: Error) {
  logger.warn("mcp.http.rejected", { module: "mcp-http" }, error);
}

/** Logs who called what: the caller's token label, the JSON-RPC method and, for tools/call, the tool. */
function logRequest(caller: string, body: unknown) {
  const message = (Array.isArray(body) ? body[0] : body) as
    { method?: unknown; params?: { name?: unknown } } | undefined;
  const method = typeof message?.method === "string" ? message.method : undefined;
  const tool = typeof message?.params?.name === "string" ? message.params.name : undefined;
  logger.info("mcp.request", { module: "mcp-http", caller, method, tool });
}

/** Answers a client on a 2025 protocol revision: a fresh server and transport, a plain JSON reply. */
async function handleLegacy(
  req: IncomingMessage,
  res: ServerResponse,
  call: { body: unknown; createServer: () => McpServer },
) {
  const server = call.createServer();
  const transport = new NodeStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, call.body);
}

/** Reads and logs one request, then answers it in the protocol revision it was sent in (stateless). */
async function handleMcp(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: Context & { caller: string },
) {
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
  logRequest(ctx.caller, body);
  if (await isLegacyRequest(await toWebRequest(req, body), body)) {
    await handleLegacy(req, res, { body, createServer: ctx.createServer });
    return;
  }
  await toNodeHandler(ctx.modern, { onerror: logMcpError })(req, res, body);
}

/** Counts a request against `limiter`; responds 429 and returns false when `key` is over its limit. */
function withinLimit(res: ServerResponse, limiter: RateLimiter, key: string): boolean {
  if (limiter.allow(key)) return true;
  const retryAfter = String(limiter.retryAfterSeconds(key));
  sendError(res, {
    status: 429,
    message: "Too many requests.",
    headers: { "Retry-After": retryAfter },
  });
  return false;
}

/**
 * Checks that apply to /mcp, in order: rate limit per IP, token, rate limit per token label, method.
 * Returns the caller's label, or null once it has responded.
 */
function passesMcpChecks(req: IncomingMessage, res: ServerResponse, ctx: Context): string | null {
  if (!withinLimit(res, ctx.limiter, clientKey(req, ctx.options.trustProxy))) return null;
  const caller = ctx.tokens === null ? NO_AUTH_LABEL : ctx.tokens.verify(bearerToken(req));
  if (caller === null) {
    const headers = { "WWW-Authenticate": "Bearer" };
    sendError(res, { status: 401, message: "Missing or invalid bearer token.", headers });
    return null;
  }
  if (!withinLimit(res, ctx.tokenLimiter, caller)) return null;
  if (req.method !== "POST") {
    const message = "Use POST. This server is stateless and opens no SSE stream.";
    sendError(res, { status: 405, message, headers: { Allow: "POST" } });
    return null;
  }
  return caller;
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
  const caller = passesMcpChecks(req, res, ctx);
  if (caller !== null) await handleMcp(req, res, { ...ctx, caller });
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
  const authenticated = options.authToken !== null || options.tokenHashesFile !== null;
  const createMcp = await mcpServerFactory(toolSet);
  const ctx: Context = {
    toolSet,
    options,
    createServer: createMcp,
    // The tools and the skill never change while the server runs, so it takes no subscriptions:
    // each would hold a connection open for nothing.
    modern: createMcpHandler(createMcp, {
      legacy: "reject",
      maxSubscriptions: 0,
      onerror: logMcpError,
    }),
    limiter: createRateLimiter(options.rateLimitPerMinute),
    tokenLimiter: createRateLimiter(options.tokenRateLimitPerMinute),
    tokens: authenticated ? createTokenStore(options) : null,
  };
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
