// server.json (the MCP Registry entry), package.json and the Dockerfile must agree: the registry
// checks the npm package's mcpName and the image's label against the server name, and the release
// workflow refuses a tag that does not match the versions.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../..");

interface ServerPackage {
  registryType: string;
  identifier: string;
  version?: string;
}

const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const pkg = JSON.parse(read("package.json")) as {
  name: string;
  version: string;
  mcpName: string;
  bin: Record<string, string>;
};
const server = JSON.parse(read("server.json")) as {
  name: string;
  version: string;
  description: string;
  packages: ServerPackage[];
};
const byType = (type: string) => server.packages.find((entry) => entry.registryType === type);

describe("server.json", () => {
  it("names the server as package.json's mcpName and the Dockerfile label do", () => {
    expect(server.name).toBe(pkg.mcpName);
    expect(read("Dockerfile")).toContain(`io.modelcontextprotocol.server.name="${pkg.mcpName}"`);
  });

  it("carries the package version everywhere", () => {
    expect(server.version).toBe(pkg.version);
    expect(byType("npm")).toMatchObject({ identifier: pkg.name, version: pkg.version });
    expect(byType("oci")?.identifier).toBe(`ghcr.io/orad86/ai-aero-tools:${pkg.version}`);
  });

  it("keeps the description within the registry's 100 characters", () => {
    expect(server.description.length).toBeLessThanOrEqual(100);
  });

  it("has a bin named after the package, so npx -y ai-aero-tools starts the server", () => {
    expect(pkg.bin[pkg.name]).toBe("./dist/mcp-server.js");
  });
});
