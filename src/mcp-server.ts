#!/usr/bin/env node

// MCP server for the public aviation tools. stdio by default; --http for Streamable HTTP.
// Run with --help for the options and environment variables (src/server/cli.ts).

import { runCli } from "./server/cli";

runCli(process.argv.slice(2)).catch((error: unknown) => {
  process.stderr.write(
    `ai-aero-tools: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
