// The skill the server delivers, read by a real MCP client over HTTP and stdio, in both protocol eras.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  Client,
  StreamableHTTPClientTransport,
  type Transport,
  type VersionNegotiationMode,
} from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";
import { afterEach, describe, expect, it } from "vitest";

import { startHttpServer } from "../../src/server/http";
import { httpOptionsFrom } from "../../src/server/http-options";
import { createTools } from "../../src/tools";
import type { CreateToolsOptions } from "../../src/tools/registry";

const ROOT = join(__dirname, "../..");
const SKILL_URI = "skill://aero-tools/SKILL.md";
const FILES = ["SKILL.md", "references/setup.md", "references/tool-catalog.md"];

let closers: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const close of closers.reverse()) await close();
  closers = [];
});

async function connect(transport: Transport, mode: VersionNegotiationMode): Promise<Client> {
  const client = new Client({ name: "test", version: "1" }, { versionNegotiation: { mode } });
  await client.connect(transport);
  closers.push(() => client.close());
  return client;
}

async function serve(options: CreateToolsOptions = {}): Promise<URL> {
  const server = await startHttpServer(
    createTools(options),
    httpOptionsFrom({ port: "0", noAuth: true }, {}),
  );
  closers.push(() => server.close());
  return new URL(server.url);
}

const transports = {
  HTTP: async () => new StreamableHTTPClientTransport(await serve()),
  stdio: async () =>
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", join(ROOT, "src/mcp-server.ts")],
      cwd: ROOT,
      stderr: "ignore",
    }),
};

describe("the skills folder", () => {
  it("breaks no rule of the skills extension", async () => {
    const skills = await loadSkills(join(ROOT, "skills"), { strict: true });
    expect(skills.entries.map((skill) => skill.uri)).toEqual([SKILL_URI]);
  });
});

describe.each([
  ["HTTP", "legacy", "2025-11-25"],
  ["HTTP", "auto", "2026-07-28"],
  ["stdio", "legacy", "2025-11-25"],
  ["stdio", "auto", "2026-07-28"],
] as const)("over %s to a client that negotiates %s", (transport, mode, version) => {
  it(`speaks ${version} and serves the tools, the prompts and the verified skill`, async () => {
    const client = await connect(await transports[transport](), mode);
    expect(client.getNegotiatedProtocolVersion()).toBe(version);

    const { tools } = await client.listTools();
    expect(tools).toHaveLength(58);
    const nearby = createTools({ domains: ["airspace"] }).tools.find(
      (tool) => tool.function.name === "find_nearby_airports",
    );
    expect(tools.find((tool) => tool.name === "find_nearby_airports")?.inputSchema).toEqual(
      nearby?.function.parameters,
    );
    const invalid = await client.callTool({ name: "calculate_pet", arguments: {} });
    expect(invalid.isError).toBe(true);
    expect(JSON.stringify(invalid.content)).toContain("xample"); // our error, not the SDK's
    expect((await client.listPrompts()).prompts).toHaveLength(6);

    const skills = new SkillsClient(client);
    expect(skills.supported).toBe(true);
    const [skill] = (await skills.list()).skills;
    if (!skill) throw new Error("no skill listed");
    expect(skill.uri).toBe(SKILL_URI);
    for (const name of FILES) {
      const file = await skills.read(skill, name);
      expect(file.verified).toBe(true);
      expect(file.text).toBe(readFileSync(join(ROOT, "skills/aero-tools", name), "utf8"));
    }
  }, 30_000);
});

describe("a server whose filters leave no recipe", () => {
  it("delivers no skill", async () => {
    const url = await serve({ domains: ["utilities"] });
    const client = await connect(new StreamableHTTPClientTransport(url), "auto");
    expect(client.getServerCapabilities()?.extensions).toBeUndefined();
    expect(client.getInstructions()).not.toContain("this server delivers");
  });
});

describe("HTTP requests of the 2026-07-28 protocol", () => {
  it("get a subscription refused at once instead of a stream held open", async () => {
    const url = await serve();
    const client = await connect(new StreamableHTTPClientTransport(url), "auto");
    await expect(client.listen({ toolsListChanged: true })).rejects.toThrow(/limit/i);
  });
});
