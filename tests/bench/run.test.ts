import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MessagesClient } from "../../bench/agent";
import { CASES } from "../../bench/cases";
import type { ResponsesClient } from "../../bench/openai-agent";
import { costUsd } from "../../bench/pricing";
import { wilson } from "../../bench/report";
import { runBenchmark, type RunConfig } from "../../bench/run";
import type { BenchCase, Expected } from "../../bench/types";

const MODEL = "claude-opus-5-6";
type Body = Anthropic.MessageCreateParamsNonStreaming;

function reply(content: unknown[], stopReason = "end_turn", model = MODEL): Anthropic.Message {
  return {
    model,
    content,
    stop_reason: stopReason,
    usage: { input_tokens: 1000, output_tokens: 100 },
  } as unknown as Anthropic.Message;
}
const say = (text: string): Anthropic.Message => reply([{ type: "text", text }]);

const fakeClient = (answer: (body: Body, call: number) => Anthropic.Message): MessagesClient => {
  let call = 0;
  return {
    // The transcript array keeps growing, so each request is copied as it was sent.
    messages: { create: (body) => Promise.resolve(answer(structuredClone(body), (call += 1))) },
  };
};

const fixed = CASES.filter((c) => typeof c.expected !== "function");
const heading = CASES.find((c) => c.id === "calc-heading") as BenchCase;

const rightAnswer = (expected: Expected): string =>
  expected.kind === "unknown" ? "UNKNOWN" : String(expected.value);

let outDir: string;
beforeEach(() => {
  outDir = mkdtempSync(join(tmpdir(), "aero-bench-"));
  vi.spyOn(console, "log").mockReturnValue();
  vi.spyOn(console, "error").mockReturnValue();
});
afterEach(() => {
  rmSync(outDir, { recursive: true });
  vi.restoreAllMocks();
});

const run = (client: MessagesClient, overrides: Partial<RunConfig> = {}) =>
  runBenchmark({
    client,
    model: MODEL,
    effort: "medium",
    arms: ["none"],
    cases: [heading],
    reps: 1,
    concurrency: 1,
    maxCostUsd: 100,
    outDir,
    ...overrides,
  });
const output = (file: string): string => readFileSync(join(outDir, file), "utf8");

describe("runBenchmark", () => {
  it("scores the right answers 100 % and empty replies 0 %", async () => {
    const oracle = fakeClient(({ messages }) => {
      const asked = messages[0]?.content as string;
      const match = fixed.find((c) => asked.startsWith(c.question)) as BenchCase;
      return say(`ANSWER: ${rightAnswer(match.expected as Expected)}`);
    });
    const right = await run(oracle, { cases: fixed });
    expect(right.map((r) => r.outcome)).toEqual(fixed.map(() => "correct"));

    const empty = await run(
      fakeClient(() => say("")),
      { cases: fixed },
    );
    expect(new Set(empty.map((r) => r.outcome))).toEqual(new Set(["no_answer"]));
  });

  it("runs a tool call and sends its result back", async () => {
    const bodies: Body[] = [];
    const client = fakeClient((body, call) => {
      bodies.push(body);
      if (call > 1) return say("ANSWER: 237");
      const { tool: name, args: input } = heading.toolCheck as { tool: string; args: object };
      return reply([{ type: "tool_use", id: "t1", name, input }], "tool_use");
    });
    const [row] = await run(client, { arms: ["aero"] });

    expect(row).toMatchObject({ outcome: "correct", turns: 2, toolCalls: ["calculate_e6b"] });
    expect(row?.usage).toMatchObject({ inputTokens: 2000, outputTokens: 200 });
    const result = (bodies[1]?.messages[2]?.content as Anthropic.ToolResultBlockParam[])[0];
    expect(result).toMatchObject({ type: "tool_result", tool_use_id: "t1" });
    expect(result?.content).toContain('"trueHeadingDeg":237');
  });

  it("gives every arm the same words and only its own tools", async () => {
    const bodies: Body[] = [];
    await run(
      fakeClient((body) => {
        bodies.push(body);
        return say("ANSWER: 237");
      }),
      { arms: ["none", "code", "aero", "web"] },
    );
    expect(new Set(bodies.map((b) => b.messages[0]?.content)).size).toBe(1);
    const names = bodies.map((b) => (b.tools ?? []).map((t) => ("name" in t ? t.name : "")));
    expect(names[0]).toEqual([]);
    expect(names[1]).toEqual(["code_execution"]);
    expect(names[2]).toContain("calculate_e6b");
    expect(names[3]).toEqual(["web_search", "web_fetch", "code_execution"]);
    for (const tool of bodies[3]?.tools?.slice(0, 2) ?? [])
      expect(tool).toMatchObject({ blocked_domains: ["github.com", "githubusercontent.com"] });
  });

  it("keeps infrastructure failures and a substituted model out of the scores", async () => {
    const client = fakeClient((_, call) => {
      if (call === 1) throw new Error("HTTP 529");
      return reply([{ type: "text", text: "ANSWER: 237" }], "end_turn", "another-model");
    });
    expect(await run(client, { reps: 2 })).toEqual([]);
    expect(output("errors.jsonl")).toMatch(/HTTP 529[\s\S]*served another-model/);
    expect(output("report.md")).toContain("2 attempt(s) lost");
  });

  it("drops an attempt when the live source changes during it", async () => {
    let reading = 0;
    const moving: BenchCase = {
      ...heading,
      expected: () => Promise.resolve({ kind: "number", value: (reading += 1), tolerance: 1 }),
    };
    expect(
      await run(
        fakeClient(() => say("ANSWER: 1")),
        { cases: [moving] },
      ),
    ).toEqual([]);
    expect(output("errors.jsonl")).toContain("live source changed");
  });

  it("stops at the cost cap and marks the report incomplete", async () => {
    const perCall = costUsd(MODEL, {
      inputTokens: 1000,
      outputTokens: 100,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      containers: 0,
      searches: 0,
    });
    const rows = await run(
      fakeClient(() => say("ANSWER: 237")),
      {
        reps: 10,
        maxCostUsd: perCall * 2.5,
      },
    );
    expect(rows).toHaveLength(3);
    expect(output("report.md")).toContain("stopped at its cost cap");
  });

  it("marks a cut-off reply as truncated, not wrong", async () => {
    const client = fakeClient(() => reply([{ type: "text", text: "ANSWER: 1" }], "max_tokens"));
    expect((await run(client))[0]?.outcome).toBe("truncated");
  });
});

describe("runBenchmark with an OpenAI model", () => {
  const model = "gpt-6.2-sol";
  const respond = (output: unknown[], extra: object = {}) =>
    ({
      model,
      status: "completed",
      output,
      usage: {
        input_tokens: 1000,
        output_tokens: 100,
        input_tokens_details: { cached_tokens: 600, cache_write_tokens: 300 },
      },
      ...extra,
    }) as unknown as OpenAI.Responses.Response;
  const message = (text: string) => ({ type: "message", content: [{ type: "output_text", text }] });
  const client = (...replies: OpenAI.Responses.Response[]) => {
    const bodies: OpenAI.Responses.ResponseCreateParamsNonStreaming[] = [];
    const create: ResponsesClient["responses"]["create"] = (body) => {
      bodies.push(structuredClone(body));
      return Promise.resolve(replies[bodies.length - 1] as OpenAI.Responses.Response);
    };
    return { responses: { create }, bodies };
  };

  it("runs a tool call and keeps the reasoning in the conversation", async () => {
    const { tool: name, args } = heading.toolCheck as { tool: string; args: object };
    const reasoning = { type: "reasoning", id: "r1", encrypted_content: "x", summary: [] };
    const call = { type: "function_call", call_id: "c1", name, arguments: JSON.stringify(args) };
    const fake = client(respond([reasoning, call]), respond([message("ANSWER: 237")]));
    const [row] = await run(fake, { model, arms: ["aero"] });

    expect(row).toMatchObject({ outcome: "correct", turns: 2, toolCalls: ["calculate_e6b"] });
    expect(row?.usage).toMatchObject({ inputTokens: 200, cacheReadTokens: 1200 });
    const sent = fake.bodies[1]?.input as { type?: string; output?: string }[];
    expect(sent.map((item) => item.type)).toEqual([
      undefined,
      "reasoning",
      "function_call",
      "function_call_output",
    ]);
    expect(sent[3]?.output).toContain('"trueHeadingDeg":237');
  });

  it("bills a code container once and accepts a dated snapshot", async () => {
    const code = { type: "code_interpreter_call", container_id: "k1" };
    const output = [code, code, message("ANSWER: 237")];
    const fake = client(respond(output, { model: `${model}-2026-12-01` }));
    const [row] = await run(fake, { model, arms: ["code"] });
    expect(row?.usage.containers).toBe(1);
    expect(row?.toolCalls).toEqual(["code_interpreter", "code_interpreter"]);
  });

  it("counts searches but not opened pages, and blocks GitHub", async () => {
    const action = (type: string) => ({ type: "web_search_call", action: { type } });
    const output = [action("search"), action("open_page"), message("ANSWER: 237")];
    const fake = client(respond(output));
    const [row] = await run(fake, { model, arms: ["web"] });
    expect(row?.usage.searches).toBe(1);
    expect(row?.toolCalls).toEqual(["web_search", "web_open_page"]);
    expect(fake.bodies[0]?.tools?.[0]).toMatchObject({
      type: "web_search",
      filters: { blocked_domains: ["github.com", "githubusercontent.com"] },
    });
  });

  it("marks a cut-off reply as truncated and drops another model's reply", async () => {
    const cut = { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } };
    const [row] = await run(client(respond([message("ANSWER: 1")], cut)), { model });
    expect(row?.outcome).toBe("truncated");
    const other = client(respond([message("ANSWER: 237")], { model: "gpt-6-luna" }));
    expect(await run(other, { model })).toEqual([]);
  });
});

it("prices input, output and cache tokens", () => {
  const million = 1_000_000;
  const usage = {
    inputTokens: million,
    outputTokens: million,
    cacheReadTokens: million,
    cacheWriteTokens: million,
    containers: 2,
    searches: 3,
  };
  expect(costUsd(MODEL, usage)).toBeCloseTo(4 + 20 + 0.2 + 5 + 0.03, 6);
  expect(costUsd("gpt-6.2-sol", usage)).toBeCloseTo(2 + 10 + 0.1 + 2.5 + 0.06 + 0.03, 6);
});

it("computes the Wilson interval", () => {
  const [low, high] = wilson(8, 10);
  expect(low).toBeCloseTo(49.0, 0);
  expect(high).toBeCloseTo(94.3, 0);
});
