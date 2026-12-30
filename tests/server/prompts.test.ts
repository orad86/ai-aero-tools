// The server's instructions and prompts, seen by a real MCP client over HTTP and stdio.

import { join } from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { afterEach, describe, expect, it } from "vitest";

import { startHttpServer, type RunningHttpServer } from "../../src/server/http";
import { httpOptionsFrom } from "../../src/server/http-options";
import { MAX_INSTRUCTIONS_CHARS, serverInstructions } from "../../src/server/instructions";
import { PROMPTS, promptsFor, promptText } from "../../src/server/prompts";
import { skillRecipes, toolsNamedIn } from "../../src/server/recipes";
import { createTools } from "../../src/tools";
import type { CreateToolsOptions } from "../../src/tools/registry";

const ROOT = join(__dirname, "../..");
const allTools = new Set(createTools().tools.map((tool) => tool.function.name));
const without = (...names: string[]) =>
  new Set([...allTools].filter((name) => !names.includes(name)));

let closers: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const close of closers.reverse()) await close();
  closers = [];
});

async function connect(transport: Transport): Promise<Client> {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(transport);
  closers.push(() => client.close());
  return client;
}

async function overHttp(options: CreateToolsOptions = {}): Promise<Client> {
  const server: RunningHttpServer = await startHttpServer(
    createTools(options),
    httpOptionsFrom({ port: "0", noAuth: true }, {}),
  );
  closers.push(() => server.close());
  return connect(new StreamableHTTPClientTransport(new URL(server.url)));
}

const overStdio = () =>
  connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", join(ROOT, "src/mcp-server.ts")],
      cwd: ROOT,
      stderr: "ignore",
    }),
  );

async function textOf(client: Client, name: string, flight?: string): Promise<string> {
  const { messages } = await client.getPrompt({ name, arguments: flight ? { flight } : {} });
  expect(messages).toHaveLength(1);
  const content = messages[0]?.content;
  return content?.type === "text" ? content.text : "";
}

describe("server instructions", () => {
  it("fit the limit and name only tools that exist", () => {
    const text = serverInstructions(allTools, PROMPTS);
    expect(text.length).toBeLessThanOrEqual(MAX_INSTRUCTIONS_CHARS);
    const named = toolsNamedIn(text);
    expect(named.length).toBeGreaterThan(10);
    expect(named.filter((name) => !allTools.has(name))).toEqual([]);
    for (const { name } of PROMPTS) expect(text).toContain(`- ${name}: `);
  });

  it("leave out a line whose tool isn't offered", () => {
    const text = serverInstructions(without("get_notams"), []);
    expect(text).not.toContain("get_notams");
    expect(text).toContain("get_metar_taf");
    expect(text).not.toContain("slash commands");
  });
});

describe("prompts", () => {
  it("take every recipe from the skill, and require tools that exist", () => {
    const names = skillRecipes().map((recipe) => recipe.name);
    for (const prompt of PROMPTS) {
      expect(prompt.recipes.filter((name) => !names.includes(name))).toEqual([]);
      expect(prompt.requiredTools.filter((name) => !allTools.has(name))).toEqual([]);
    }
  });

  it("are left out without a tool they can't do without", () => {
    const names = promptsFor(without("check_plan_assumptions")).map((prompt) => prompt.name);
    expect(names).toEqual(["plan-flight", "quick-weather", "cross-check-ofp"]);
  });

  it("name the other tools that are missing, and no field value", () => {
    const watch = PROMPTS.find(({ name }) => name === "watch-flight");
    if (!watch) throw new Error("no watch-flight prompt");
    expect(promptText(watch, "", without("get_notams"))).toContain(
      "This server doesn't offer get_notams: skip those calls",
    );
    expect(promptText(watch, "", allTools)).not.toContain("doesn't offer");
  });
});

describe.each([
  ["HTTP", () => overHttp()],
  ["stdio", overStdio],
])("over %s", (_transport, open) => {
  it("a client gets the instructions, the prompts and a whole recipe", async () => {
    const client = await open();
    expect(client.getInstructions()).toContain("never answer from memory");

    const { prompts } = await client.listPrompts();
    expect(prompts.map((prompt) => prompt.name)).toEqual(PROMPTS.map((prompt) => prompt.name));
    expect(prompts[0]?.arguments).toMatchObject([{ name: "flight", required: false }]);

    const challenge = await textOf(client, "challenge-plan", " LLBG to LCLK ");
    expect(challenge).toContain("Flight: LLBG to LCLK\n");
    expect(challenge).toContain("Work in rounds");
    expect(challenge).toContain("Having an answer to everything is not an approval.");
    expect(challenge).not.toContain("**OFP cross-check:**");

    const plan = await textOf(client, "plan-flight");
    expect(plan).toContain("No flight is given");
    expect(plan).toContain("**Local VFR trip:**");
    expect(plan).toContain("**IFR cross-country");
  }, 30_000);
});

describe("filters", () => {
  it("apply to a running server's instructions and prompts", async () => {
    const client = await overHttp({ domains: ["weather"] });
    const { prompts } = await client.listPrompts();
    expect(prompts.map((prompt) => prompt.name)).toContain("quick-weather");
    expect(prompts.map((prompt) => prompt.name)).not.toContain("cross-check-ofp");
    expect(client.getInstructions()).not.toContain("find_enroute_route");
    await expect(client.getPrompt({ name: "cross-check-ofp" })).rejects.toThrow(
      /Unknown prompt: cross-check-ofp\. Available: /,
    );
  });
});
