// Settings for the HTTP transport, from command-line flags and environment variables.

export interface HttpOptions {
  port: number;
  host: string;
  /** Required bearer token; null only with --no-auth. */
  authToken: string | null;
  /** Host header names (without port) the server answers. Empty: any. */
  allowedHosts: string[];
  /** Requests per client IP per minute. 0 turns the limit off. */
  rateLimitPerMinute: number;
  /** Origins allowed by CORS. Empty: CORS off. "*" allows any. */
  corsOrigins: string[];
  /** Take the client IP from the first X-Forwarded-For hop (set behind a reverse proxy). */
  trustProxy: boolean;
  maxBodyBytes: number;
}

export interface HttpFlags {
  port?: string;
  host?: string;
  noAuth?: boolean;
}

type Env = Record<string, string | undefined>;

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "::1", "[::1]"];
export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

const list = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

function integer(value: string, name: string, { min, max }: { min: number; max: number }): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(
      `${name} must be an integer from ${String(min)} to ${String(max)}, got "${value}".`,
    );
  }
  return parsed;
}

export function isLoopback(host: string): boolean {
  return LOOPBACK_HOSTS.includes(host.toLowerCase());
}

function authTokenFrom(env: Env, noAuth: boolean): string | null {
  if (noAuth) return null;
  const token = env.AERO_MCP_AUTH_TOKEN?.trim();
  if (!token) {
    throw new Error(
      "AERO_MCP_AUTH_TOKEN is not set. The HTTP server needs a bearer token, e.g. AERO_MCP_AUTH_TOKEN=$(openssl rand -hex 32). Pass --no-auth to run without one (local testing only).",
    );
  }
  if (token.length < 16) throw new Error("AERO_MCP_AUTH_TOKEN must be at least 16 characters.");
  return token;
}

/** Explicit AERO_MCP_ALLOWED_HOSTS; otherwise loopback names when bound to loopback, and any host when not. */
function allowedHostsFor(host: string, env: Env): string[] {
  const configured = list(env.AERO_MCP_ALLOWED_HOSTS).map((name) => name.toLowerCase());
  if (configured.length > 0) return configured;
  return isLoopback(host) ? LOOPBACK_HOSTS : [];
}

/** Resolves the HTTP settings. Throws with an actionable message on a missing token or a bad value. */
export function httpOptionsFrom(flags: HttpFlags, env: Env = process.env): HttpOptions {
  const host = flags.host ?? env.HOST ?? "127.0.0.1";
  return {
    port: integer(flags.port ?? env.PORT ?? "3000", "PORT", { min: 0, max: 65535 }),
    host,
    authToken: authTokenFrom(env, flags.noAuth ?? false),
    allowedHosts: allowedHostsFor(host, env),
    rateLimitPerMinute: integer(env.AERO_MCP_RATE_LIMIT ?? "60", "AERO_MCP_RATE_LIMIT", {
      min: 0,
      max: 100_000,
    }),
    corsOrigins: list(env.AERO_MCP_CORS_ORIGINS),
    trustProxy: env.AERO_MCP_TRUST_PROXY === "1" || env.AERO_MCP_TRUST_PROXY === "true",
    maxBodyBytes: DEFAULT_MAX_BODY_BYTES,
  };
}
