// Request checks that run before a request reaches the MCP transport.

import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { HttpOptions } from "./http-options";

export interface HttpError {
  status: number;
  message: string;
  headers?: Record<string, string>;
  /** JSON-RPC error code. Default -32000 (server error). */
  code?: number;
}

/** Writes a JSON-RPC error body, which MCP clients understand. */
export function sendError(
  res: ServerResponse,
  { status, message, headers = {}, code = -32000 }: HttpError,
) {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }));
}

const digest = (value: string) => createHash("sha256").update(value).digest();

/** The token in the `Authorization: Bearer <token>` header, or "" when there is none. */
export function bearerToken(req: IncomingMessage): string {
  // String slicing, not a regex: /^Bearer\s+(.+)$/ backtracks on long runs of spaces.
  const header = req.headers.authorization ?? "";
  if (header.slice(0, 7).toLowerCase() !== "bearer ") return "";
  return header.slice(7).trim();
}

/** Constant-time check of the `Authorization: Bearer <token>` header. */
export function hasValidToken(req: IncomingMessage, token: string): boolean {
  return timingSafeEqual(digest(bearerToken(req)), digest(token));
}

/** The Host header without its port, lower-cased. Handles bracketed IPv6. */
export function hostName(req: IncomingMessage): string {
  const host = (req.headers.host ?? "").toLowerCase();
  if (host.startsWith("[")) return host.slice(0, host.indexOf("]") + 1);
  return host.split(":")[0] ?? "";
}

/** Blocks DNS rebinding: only the configured host names may address the server. */
export function isAllowedHost(req: IncomingMessage, allowedHosts: readonly string[]): boolean {
  return allowedHosts.length === 0 || allowedHosts.includes(hostName(req));
}

export function clientKey(req: IncomingMessage, trustProxy: boolean): string {
  const forwarded = req.headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  return trustProxy && first ? first : (req.socket.remoteAddress ?? "unknown");
}

/** Sets CORS headers when the request's Origin is allowed. Returns false for a disallowed browser origin. */
export function applyCors(
  req: IncomingMessage,
  res: ServerResponse,
  options: HttpOptions,
): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // not a browser cross-origin request
  const allowed = options.corsOrigins.includes("*") || options.corsOrigins.includes(origin);
  if (!allowed) return false;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Method, Mcp-Name",
  );
  return true;
}

/** Reads and parses a JSON body, refusing more than `maxBytes`. */
export async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const declared = Number(req.headers["content-length"] ?? 0);
  if (declared > maxBytes) throw new BodyTooLargeError();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) throw new BodyTooLargeError();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

export class BodyTooLargeError extends Error {
  constructor() {
    super("Request body is too large.");
  }
}
