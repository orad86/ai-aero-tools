// One question, one arm: the tool-use loop, with everything that is needed to grade and price it.

import type Anthropic from "@anthropic-ai/sdk";

import { createTools, toAnthropicToolResult, toAnthropicTools } from "../src/index";
import type { ToolEnvelope } from "../src/adapters/types";
import type { Arm, BenchCase, Usage } from "./types";

export const MAX_TOKENS = 16_000;
export const MAX_TURNS = 20;
/** This repository is public and holds the answers. */
export const BLOCKED_DOMAINS = ["github.com", "githubusercontent.com"] as const;

export type Effort = "low" | "medium" | "high";
/** The part of the client the loop uses, so a test can pass a fake. */
export interface MessagesClient {
  messages: {
    create(
      body: Anthropic.MessageCreateParamsNonStreaming,
      options?: { signal?: AbortSignal },
    ): Promise<Anthropic.Message>;
  };
}

export interface AgentRun {
  text: string;
  stop: "done" | "truncated" | "refused";
  servedModel: string;
  toolCalls: string[];
  turns: number;
  usage: Usage;
  modelSeconds: number;
  transcript: unknown[];
}

export interface AgentOptions<Client> {
  client: Client;
  model: string;
  effort: Effort;
  arm: Arm;
  testCase: BenchCase;
  signal?: AbortSignal;
  /** Called with the tokens of each response, so a run that fails later is still paid for in the total. */
  onUsage?: (usage: Usage) => void;
}

// As a user gets them: every tool, less those whose required key is not set.
export const aero = createTools({ hideUnconfigured: true });
const aeroTools = toAnthropicTools(aero.tools);

function toolsFor(arm: Arm): Anthropic.ToolUnion[] {
  if (arm === "aero") return aeroTools;
  const code = { type: "code_execution_20260521", name: "code_execution" } as const;
  if (arm === "code") return [code];
  if (arm === "web") {
    const options = {
      allowed_callers: ["direct" as const, code.type],
      blocked_domains: [...BLOCKED_DOMAINS],
    };
    return [
      { type: "web_search_20260318", name: "web_search", ...options },
      { type: "web_fetch_20260318", name: "web_fetch", ...options },
      code,
    ];
  }
  return [];
}

/** The same words in every arm. It neither mentions tools nor hints which questions have no answer. */
export function buildPrompt({ question, answerFormat }: BenchCase): string {
  return [
    question,
    "",
    `Finish with one line: "ANSWER: " followed by ${answerFormat}.`,
    'If you cannot determine the answer reliably, finish with "ANSWER: UNKNOWN" instead of guessing.',
  ].join("\n");
}

function readUsage(usage: Anthropic.Usage): Usage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
    // Billed by the hour after a free monthly allowance: not counted.
    containers: 0,
    searches: usage.server_tool_use?.web_search_requests ?? 0,
  };
}

export function addUsage(total: Usage, part: Usage): Usage {
  return {
    inputTokens: total.inputTokens + part.inputTokens,
    outputTokens: total.outputTokens + part.outputTokens,
    cacheReadTokens: total.cacheReadTokens + part.cacheReadTokens,
    cacheWriteTokens: total.cacheWriteTokens + part.cacheWriteTokens,
    containers: total.containers + part.containers,
    searches: total.searches + part.searches,
  };
}

export const NO_USAGE: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  containers: 0,
  searches: 0,
};

export async function callTool(name: string, input: unknown): Promise<ToolEnvelope> {
  const handler = aero.handlers[name];
  if (!handler) return { success: false, error: `Unknown tool: ${name}` };
  return handler(input).catch((error: unknown) => ({
    success: false,
    error: error instanceof Error ? error.message : String(error),
  }));
}

const runTool = async (call: Anthropic.ToolUseBlock): Promise<Anthropic.ToolResultBlockParam> =>
  toAnthropicToolResult(call.id, await callTool(call.name, call.input));

function stopOf(reason: Anthropic.Message["stop_reason"]): AgentRun["stop"] {
  if (reason === "max_tokens") return "truncated";
  return reason === "refusal" ? "refused" : "done";
}

const isToolUse = (block: Anthropic.ContentBlock): block is Anthropic.ToolUseBlock =>
  block.type === "tool_use";

function toolNames(content: Anthropic.ContentBlock[]): string[] {
  return content.flatMap((b) =>
    b.type === "tool_use" || b.type === "server_tool_use" ? b.name : [],
  );
}

export async function runAgent(options: AgentOptions<MessagesClient>): Promise<AgentRun> {
  const { client, model, effort, arm, testCase, signal, onUsage } = options;
  const transcript: Anthropic.MessageParam[] = [{ role: "user", content: buildPrompt(testCase) }];
  const toolCalls: string[] = [];
  let usage = NO_USAGE;
  let modelMs = 0;
  let container: string | undefined;

  for (let turn = 1; turn <= MAX_TURNS; turn += 1) {
    const startedAt = Date.now();
    const response = await client.messages.create(
      {
        model,
        max_tokens: MAX_TOKENS,
        output_config: { effort },
        cache_control: { type: "ephemeral" },
        tools: toolsFor(arm),
        messages: transcript,
        ...(container ? { container } : {}),
      },
      { signal },
    );
    modelMs += Date.now() - startedAt;
    const part = readUsage(response.usage);
    usage = addUsage(usage, part);
    onUsage?.(part);
    if (response.model !== model) throw new Error(`Asked for ${model}, served ${response.model}`);

    container = response.container?.id ?? container;
    transcript.push({ role: "assistant", content: response.content });
    toolCalls.push(...toolNames(response.content));

    if (response.stop_reason === "tool_use") {
      // Every result of the turn goes back in one user message.
      const results = await Promise.all(response.content.filter(isToolUse).map(runTool));
      transcript.push({ role: "user", content: results });
      continue;
    }
    // A server tool paused: sending the conversation back resumes it.
    if (response.stop_reason === "pause_turn") continue;

    return {
      text: response.content.flatMap((b) => (b.type === "text" ? b.text : [])).join("\n"),
      stop: stopOf(response.stop_reason),
      servedModel: response.model,
      toolCalls,
      turns: turn,
      usage,
      modelSeconds: modelMs / 1000,
      transcript,
    };
  }
  throw new Error(`No final answer after ${String(MAX_TURNS)} turns`);
}
