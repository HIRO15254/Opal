// Claude models, prices and limits for the generated UI editor. No DB imports: pages read this too.

export const MODEL_IDS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"] as const;
export type ModelId = (typeof MODEL_IDS)[number];

// USD / 1M tokens (Claude API prices for prompts up to 100k tokens).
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
  id: ModelId;
  label: string;
  price: { input: number; cacheWrite: number; cacheRead: number; output: number };
}>;
export const EFFORTS = ["low", "medium", "high"] as const;
export type Effort = (typeof EFFORTS)[number];
export const DEFAULT_MODEL: ModelId = "claude-sonnet-5-5";
export const DEFAULT_EFFORT: Effort = "low";
export const MONTHLY_BUDGET_USD = 30;
export const PROMPT_MAX = 2000;
export const INSTRUCTIONS_MAX = 1000;
export const MAX_OUTPUT_TOKENS = 16_000;
/** $10 per 1000 searches. */
export const WEB_SEARCH_USD = 0.01;
export const WEB_LIMITS = { searches: 3, fetches: 3, fetchTokens: 8000 } as const;

export interface TokenUsage {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
  webSearches: number;
  webFetches: number;
}

/** A web page Claude read while editing. */
export interface Source {
  url: string;
  title: string;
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
  return tokens / 1e6 + u.webSearches * WEB_SEARCH_USD;
}

export function usdText(v: number): string {
  return v < 0.01 ? `$${v.toFixed(4)}` : `$${v.toFixed(2)}`;
}

export function modelLabel(id: string): string {
  return MODELS.find((m) => m.id === id)?.label ?? id;
}
