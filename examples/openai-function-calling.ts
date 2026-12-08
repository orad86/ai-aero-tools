// GPT with every public tool, through OpenAI Chat Completions function calling.
// The tools are already in OpenAI's function format, so no adapter is needed.
// Run: OPENAI_API_KEY=... npx tsx --tsconfig examples/tsconfig.json examples/openai-function-calling.ts "your question"

import OpenAI from "openai";

import { handlers, setLogLevel, tools } from "ai-aero-tools";

setLogLevel("warn");

const MODEL = "gpt-4.1";
const MAX_TURNS = 20;

const openai = new OpenAI();

/** Runs one function call; bad JSON, an unknown tool or a thrown error becomes an error result. */
async function runTool(name: string, rawArguments: string): Promise<unknown> {
  const handler = handlers[name];
  if (!handler) return { success: false, error: `Unknown tool: ${name}` };
  try {
    return await handler(JSON.parse(rawArguments));
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function main(): Promise<void> {
  const question =
    process.argv[2] ?? "When are sunrise and sunset at LLBG on 21 December 2026, in UTC?";
  const messages: OpenAI.ChatCompletionMessageParam[] = [{ role: "user", content: question }];

  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const response = await openai.chat.completions.create({
      model: MODEL,
      messages,
      tools: tools as OpenAI.ChatCompletionTool[],
    });
    const message = response.choices[0]?.message;
    if (!message) throw new Error("No reply from the model.");
    messages.push(message);

    const calls = (message.tool_calls ?? []).filter((call) => call.type === "function");
    if (calls.length === 0) {
      console.log(message.content ?? message.refusal ?? "(no reply)");
      return;
    }
    for (const call of calls) {
      console.log(`→ ${call.function.name} ${call.function.arguments}`);
      const result = await runTool(call.function.name, call.function.arguments);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  console.error(`Stopped after ${String(MAX_TURNS)} turns.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
