import { describe, expect, it } from "vitest";

import { runCli } from "../../src/server/cli";

function capture() {
  const output = { out: "", err: "" };
  return {
    output,
    io: {
      out: (text: string) => (output.out += text),
      err: (text: string) => (output.err += text),
    },
  };
}

describe("CLI", () => {
  it("prints help listing every flag and AERO_MCP_* variable", async () => {
    const { output, io } = capture();
    await runCli(["--help"], io);
    for (const word of [
      "--stdio",
      "--http",
      "--port",
      "--host",
      "--no-auth",
      "AERO_MCP_AUTH_TOKEN",
      "AERO_MCP_ALLOWED_HOSTS",
      "AERO_MCP_RATE_LIMIT",
      "AERO_MCP_CORS_ORIGINS",
      "AERO_TOOLS_DOMAINS",
    ]) {
      expect(output.out).toContain(word);
    }
  });

  it("prints the version", async () => {
    const { output, io } = capture();
    await runCli(["-v"], io);
    expect(output.out).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("refuses --stdio together with --http", async () => {
    await expect(runCli(["--stdio", "--http"], capture().io)).rejects.toThrow(/--stdio or --http/);
  });

  it("rejects an unknown flag", async () => {
    await expect(runCli(["--htp"], capture().io)).rejects.toThrow(/--htp/);
  });

  it("refuses --http without a token", async () => {
    const saved = process.env.AERO_MCP_AUTH_TOKEN;
    delete process.env.AERO_MCP_AUTH_TOKEN;
    try {
      await expect(runCli(["--http", "--port", "0"], capture().io)).rejects.toThrow(
        /AERO_MCP_AUTH_TOKEN/,
      );
    } finally {
      if (saved !== undefined) process.env.AERO_MCP_AUTH_TOKEN = saved;
    }
  });
});
