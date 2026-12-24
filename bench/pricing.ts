import type { Usage } from "./types";

interface Price {
  input: number;
  output: number;
  cacheRead: number;
}

/** USD per million tokens, Anthropic first-party API list prices as of 2026-12-10. */
const PRICES: Record<string, Price> = {
  "claude-opus-5-6": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheRead: 0.1 },
};
/** A 5-minute cache write costs 1.25 times the input price. */
const CACHE_WRITE_FACTOR = 1.25;

export const PRICED_MODELS = Object.keys(PRICES);

export function costUsd(model: string, usage: Usage): number {
  const price = PRICES[model];
  if (!price) throw new Error(`No price for ${model}. Known: ${PRICED_MODELS.join(", ")}`);
  const total =
    usage.inputTokens * price.input +
    usage.cacheWriteTokens * price.input * CACHE_WRITE_FACTOR +
    usage.cacheReadTokens * price.cacheRead +
    usage.outputTokens * price.output;
  return total / 1_000_000;
}
