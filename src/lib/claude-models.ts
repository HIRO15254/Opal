// Claude models, prices and the monthly budget. No DB imports: pages read this too.

// USD / 1M tokens (Claude API prices for prompts up to 100k tokens). Every model the usage table
// may name is listed, so that its label shows in Settings.
export const MODELS = [
  {
    id: "claude-haiku-5-5",
    label: "Haiku 5.5",
    price: { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 },
  },
  {
    id: "claude-sonnet-5-5",
    label: "Sonnet 5.5",
    price: { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 },
  },
  {
    id: "claude-opus-5-5",
    label: "Opus 5.5",
    price: { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 },
  },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  price: { input: number; cacheWrite: number; cacheRead: number; output: number };
}>;
export type ModelId = (typeof MODELS)[number]["id"];
export type Effort = "low" | "medium" | "high";
export const DEFAULT_MODEL: ModelId = "claude-sonnet-5-5";
/** Shared by every Claude call of the app. */
export const MONTHLY_BUDGET_USD = 30;
export const MAX_OUTPUT_TOKENS = 16_000;

export interface TokenUsage {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

export function costUsd(model: ModelId, u: TokenUsage): number {
  const p = MODELS.find((m) => m.id === model)?.price;
  if (!p) {
    return 0;
  }
  const tokens =
    u.input * p.input +
    u.cacheWrite * p.cacheWrite +
    u.cacheRead * p.cacheRead +
    u.output * p.output;
  return tokens / 1e6;
}

export function usdText(v: number): string {
  return v < 0.01 ? `$${v.toFixed(4)}` : `$${v.toFixed(2)}`;
}

export function modelLabel(id: string): string {
  return MODELS.find((m) => m.id === id)?.label ?? id;
}
