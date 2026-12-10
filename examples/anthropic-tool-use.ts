// Claude with every public tool, through the Anthropic Messages API: a manual tool-use loop.
// Run: ANTHROPIC_API_KEY=... npx tsx --tsconfig examples/tsconfig.json examples/anthropic-tool-use.ts "your question"
//
// Every tool works without a key; the chart tools return images, which toAnthropicToolResult passes on.

import Anthropic from "@anthropic-ai/sdk";

import { createTools, setLogLevel, toAnthropicToolResult, toAnthropicTools } from "ai-aero-tools";

setLogLevel("warn");

const MODEL = "claude-opus-5-5";
const MAX_TURNS = 20;

// Leave out tools whose required key is not set, so Claude is not offered a tool that cannot work.
const { tools, handlers } = createTools({ hideUnconfigured: true });
const client = new Anthropic();

/** Runs one tool call; an unknown tool or a thrown error becomes an error result Claude can read. */
async function runTool(block: Anthropic.Beta.BetaToolUseBlock) {
  const handler = handlers[block.name];
  const result = handler
    ? await handler(block.input).catch((error: unknown) => ({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      }))
    : { success: false, error: `Unknown tool: ${block.name}` };
  return toAnthropicToolResult(block.id, result);
}

async function main(): Promise<void> {
  const question =
    process.argv[2] ??
    "What are the METAR and TAF for LLBG, and what crosswind would I have on runway 12?";
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: question }];

  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      // If a safety classifier declines the request, the API retries it on its recommended fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      // The tool definitions are long and the same every turn: cache the prompt prefix.
      cache_control: { type: "ephemeral" },
      tools: toAnthropicTools(tools),
      messages,
    });

    if (response.stop_reason === "refusal") {
      console.error("The request was declined.");
      return;
    }
    messages.push({ role: "assistant", content: response.content });

    for (const block of response.content) {
      if (block.type === "text") console.log(block.text);
    }
    if (response.stop_reason === "max_tokens") {
      console.error("Stopped at max_tokens.");
      return;
    }
    if (response.stop_reason !== "tool_use") return;

    // Answer every tool call of the turn in one user message.
    const calls = response.content.filter(
      (block): block is Anthropic.Beta.BetaToolUseBlock => block.type === "tool_use",
    );
    for (const call of calls) console.log(`→ ${call.name} ${JSON.stringify(call.input)}`);
    messages.push({ role: "user", content: await Promise.all(calls.map(runTool)) });
  }
  console.error(`Stopped after ${String(MAX_TURNS)} turns.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
