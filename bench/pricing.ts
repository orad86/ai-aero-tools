import type { Usage } from "./types";

interface Price {
  input: number;
  output: number;
  cacheRead: number;
  /** USD per code container, where one is billed per session. */
  container?: number;
}

/**
 * USD per million tokens. Anthropic list prices as of 2026-12-10, OpenAI as of 2026-12-24 (standard tier,
 * requests up to 272,000 input tokens; longer ones cost more than this).
 */
const PRICES: Record<string, Price> = {
  "claude-opus-5-6": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheRead: 0.1 },
  "gpt-6.3-astra": { input: 8, output: 40, cacheRead: 0.4, container: 0.03 },
  "gpt-6.2-sol": { input: 2, output: 10, cacheRead: 0.1, container: 0.03 },
};
/** The default cache write (5 minutes at Anthropic, 30 at OpenAI) costs 1.25 times the input price. */
const CACHE_WRITE_FACTOR = 1.25;
/** USD per web search, the same at Anthropic and OpenAI. */
const SEARCH_USD = 0.01;

export const PRICED_MODELS = Object.keys(PRICES);

export function costUsd(model: string, usage: Usage): number {
  const price = PRICES[model];
  if (!price) throw new Error(`No price for ${model}. Known: ${PRICED_MODELS.join(", ")}`);
  const total =
    usage.inputTokens * price.input +
    usage.cacheWriteTokens * price.input * CACHE_WRITE_FACTOR +
    usage.cacheReadTokens * price.cacheRead +
    usage.outputTokens * price.output;
  const fees = usage.containers * (price.container ?? 0) + usage.searches * SEARCH_USD;
  return total / 1_000_000 + fees;
}
