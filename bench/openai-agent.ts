// The same loop as agent.ts, for OpenAI models through the Responses API.

import type OpenAI from "openai";

import { toAnthropicToolResult } from "../src/index";
import {
  addUsage,
  aero,
  BLOCKED_DOMAINS,
  buildPrompt,
  callTool,
  MAX_TOKENS,
  MAX_TURNS,
  NO_USAGE,
  type AgentOptions,
  type AgentRun,
} from "./agent";
import type { Arm, Usage } from "./types";

type Responses = OpenAI.Responses.Response;
type Item = OpenAI.Responses.ResponseInputItem;
type Call = OpenAI.Responses.ResponseFunctionToolCall;

/** The part of the client the loop uses, so a test can pass a fake. */
export interface ResponsesClient {
  responses: {
    create(
      body: OpenAI.Responses.ResponseCreateParamsNonStreaming,
      options?: { signal?: AbortSignal },
    ): Promise<Responses>;
  };
}

const aeroTools = aero.tools.map(
  ({ function: { name, description, parameters } }): OpenAI.Responses.FunctionTool => ({
    type: "function",
    name,
    description,
    parameters: parameters as Record<string, unknown>,
    strict: false,
  }),
);

function toolsFor(arm: Arm): OpenAI.Responses.Tool[] {
  if (arm === "aero") return aeroTools;
  const code = { type: "code_interpreter", container: { type: "auto" } } as const;
  if (arm === "code") return [code];
  // The API takes blocked_domains; the SDK's type does not list it yet.
  const filters = {
    blocked_domains: [...BLOCKED_DOMAINS],
  } as OpenAI.Responses.WebSearchTool.Filters;
  if (arm === "web") return [{ type: "web_search", filters }, code];
  return [];
}

/** `input_tokens` is the total, cached and cache-written tokens included. */
function readUsage(response: Responses, newContainers: number): Usage {
  const { usage } = response;
  if (!usage) throw new Error("The response has no token usage");
  const { cached_tokens: read, cache_write_tokens: written = 0 } = usage.input_tokens_details;
  return {
    inputTokens: usage.input_tokens - read - written,
    outputTokens: usage.output_tokens,
    cacheReadTokens: read,
    cacheWriteTokens: written,
    containers: newContainers,
    searches: response.output.filter(
      (item) => item.type === "web_search_call" && item.action.type === "search",
    ).length,
  };
}

async function runCall(call: Call): Promise<Item> {
  let args: unknown;
  try {
    args = JSON.parse(call.arguments);
  } catch {
    const output = "The arguments are not valid JSON";
    return { type: "function_call_output", call_id: call.call_id, output };
  }
  const { content } = toAnthropicToolResult(call.call_id, await callTool(call.name, args));
  const output =
    typeof content === "string"
      ? content
      : content.map((part) =>
          part.type === "text"
            ? { type: "input_text" as const, text: part.text }
            : {
                type: "input_image" as const,
                detail: "auto" as const,
                image_url: `data:${part.source.media_type};base64,${part.source.data}`,
              },
        );
  return { type: "function_call_output", call_id: call.call_id, output };
}

function stopOf(response: Responses): AgentRun["stop"] {
  if (response.status === "incomplete")
    return response.incomplete_details?.reason === "content_filter" ? "refused" : "truncated";
  if (response.status !== "completed")
    throw new Error(response.error?.message ?? `Response status ${String(response.status)}`);
  const refused = response.output.some(
    (item) => item.type === "message" && item.content.some((part) => part.type === "refusal"),
  );
  return refused ? "refused" : "done";
}

export async function runOpenAiAgent(options: AgentOptions<ResponsesClient>): Promise<AgentRun> {
  const { client, model, effort, arm, testCase, signal, onUsage } = options;
  const transcript: Item[] = [{ role: "user", content: buildPrompt(testCase) }];
  const toolCalls: string[] = [];
  const containers = new Set<string>();
  let usage = NO_USAGE;
  let modelMs = 0;

  for (let turn = 1; turn <= MAX_TURNS; turn += 1) {
    const startedAt = Date.now();
    const response = await client.responses.create(
      {
        model,
        max_output_tokens: MAX_TOKENS,
        reasoning: { effort },
        tools: toolsFor(arm),
        input: transcript,
        // Nothing is kept at OpenAI, so the reasoning has to travel with the conversation.
        store: false,
        include: ["reasoning.encrypted_content"],
      },
      { signal },
    );
    modelMs += Date.now() - startedAt;

    const seen = containers.size;
    for (const item of response.output)
      if (item.type === "code_interpreter_call") containers.add(item.container_id);
    const part = readUsage(response, containers.size - seen);
    usage = addUsage(usage, part);
    onUsage?.(part);
    // OpenAI may name the dated snapshot behind the model.
    if (response.model !== model && !response.model.startsWith(`${model}-20`))
      throw new Error(`Asked for ${model}, served ${response.model}`);

    const stop = stopOf(response);
    transcript.push(...(response.output as Item[]));
    const calls = response.output.filter((item): item is Call => item.type === "function_call");
    toolCalls.push(
      ...response.output.flatMap((item) => {
        if (item.type === "function_call") return item.name;
        if (item.type === "web_search_call") return `web_${item.action.type}`;
        return item.type === "code_interpreter_call" ? "code_interpreter" : [];
      }),
    );
    if (stop === "done" && calls.length > 0) {
      transcript.push(...(await Promise.all(calls.map(runCall))));
      continue;
    }

    const text = response.output
      .flatMap((item) => (item.type === "message" ? item.content : []))
      .flatMap((c) => (c.type === "output_text" ? c.text : []))
      .join("\n");
    return {
      text,
      stop,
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
