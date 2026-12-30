// Command-line interface of the MCP server: stdio by default, --http for Streamable HTTP.

import { parseArgs } from "node:util";

import { serveStdio } from "@modelcontextprotocol/server/stdio";

import { createTools } from "../tools";
import { toolOptionsFromEnv } from "../mcp-options";
import { logger, setLogToStderr } from "../utils/logger";
import { mcpServerFactory, SERVER_VERSION, type McpToolSet } from "./create-server";
import { startHttpServer } from "./http";
import { httpOptionsFrom, isLoopback } from "./http-options";

export const HELP = `ai-aero-tools ${SERVER_VERSION}: aviation tools over the Model Context Protocol.

Usage:
  ai-aero-tools                    stdio transport (for Claude Desktop, Claude Code, Cursor, ...)
  ai-aero-tools --http [options]   Streamable HTTP at POST /mcp, health at GET /health

Options:
  --stdio            Serve over stdio (the default; overrides the Docker image's --http)
  --http             Serve over HTTP instead of stdio
  --port <n>         HTTP port (env PORT, default 3000)
  --host <addr>      Bind address (env HOST, default 127.0.0.1)
  --no-auth          Run HTTP without a bearer token (local testing only)
  -h, --help         Show this help
  -v, --version      Show the version

Environment:
  AERO_MCP_AUTH_TOKEN           Bearer token clients must send (16+ chars; this or the next is required with --http)
  AERO_MCP_TOKEN_HASHES_FILE    JSON file of {"<label>": "<sha256 of token>"}, one per caller; re-read when it changes
  AERO_MCP_ALLOWED_HOSTS        Host names the server answers (default: loopback names when bound to loopback, any otherwise)
  AERO_MCP_RATE_LIMIT           Requests per client IP per minute, before the token check (default 60, 0 = off)
  AERO_MCP_TOKEN_RATE_LIMIT     Requests per token label per minute, after the token check (default 0 = off)
  AERO_MCP_CORS_ORIGINS         Allowed browser origins, comma-separated, or * (default: CORS off)
  AERO_MCP_TRUST_PROXY=1        Rate-limit by the first X-Forwarded-For hop (behind a reverse proxy)
  AERO_TOOLS_DOMAINS            Serve only these domains, e.g. weather,navigation
  AERO_TOOLS_EXCLUDE            Leave out these tools, e.g. get_winds_aloft
  AERO_TOOLS_HIDE_UNCONFIGURED=1  Leave out tools whose API key is not set
  SKYLINK_NOTAM_API_KEY, NOTAMIFY_API_KEY  NOTAM keys (get_notams needs one)
  API_NINJAS_KEY                Optional vendor key; see the README
`;

type Write = (text: string) => void;

export interface CliOutput {
  /** Help and version. */
  out: Write;
  /** Status lines and warnings (stdout belongs to the stdio transport). */
  err: Write;
}

const processOutput: CliOutput = {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
};

const parse = (argv: string[]) =>
  parseArgs({
    args: argv,
    strict: true,
    options: {
      stdio: { type: "boolean" },
      http: { type: "boolean" },
      port: { type: "string" },
      host: { type: "string" },
      "no-auth": { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  }).values;

async function serveOverStdio(toolSet: McpToolSet) {
  serveStdio(await mcpServerFactory(toolSet), {
    onerror: (error) => {
      logger.warn("mcp.stdio.error", { module: "mcp-stdio" }, error);
    },
  });
}

async function serveHttp(toolSet: McpToolSet, values: ReturnType<typeof parse>, write: Write) {
  const options = httpOptionsFrom({
    port: values.port,
    host: values.host,
    noAuth: values["no-auth"],
  });
  const running = await startHttpServer(toolSet, options);
  write(
    `ai-aero-tools ${SERVER_VERSION} serving ${String(toolSet.tools.length)} tools at ${running.url}\n`,
  );
  if (options.authToken === null && options.tokenHashesFile === null && !isLoopback(options.host)) {
    write(
      `WARNING: --no-auth on ${options.host}: anyone who can reach this port can call every tool.\n`,
    );
  }
  const shutdown = () => void running.close().then(() => process.exit(0));
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

/** Runs the CLI. Resolves once the server is up; rejects with an actionable message on bad input. */
export async function runCli(argv: string[], output: CliOutput = processOutput): Promise<void> {
  const values = parse(argv);
  if (values.help || values.version) {
    output.out(values.help ? HELP : `${SERVER_VERSION}\n`);
    return;
  }
  if (values.stdio && values.http) throw new Error("Choose one transport: --stdio or --http.");
  setLogToStderr(true); // stdout belongs to the stdio transport
  const toolSet = createTools(toolOptionsFromEnv());
  await (values.http ? serveHttp(toolSet, values, output.err) : serveOverStdio(toolSet));
}
