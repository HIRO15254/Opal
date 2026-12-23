// Server only: calls the Claude Messages API with the Worker's fetch.
import { HTTPException } from "hono/http-exception";
import { env } from "void/env";
import { z } from "zod";
import type { Effort, ModelId, TokenUsage } from "./claude-models";
import { MAX_OUTPUT_TOKENS } from "./claude-models";

/** A failure shown to the user as is (Japanese). */
export class ClaudeError extends Error {}

/** This month's budget is spent: no Claude call can be made until the next month. */
export class BudgetError extends ClaudeError {}

export interface SystemBlock {
  type: "text";
  text: string;
  cache_control?: { type: "ephemeral" };
}

export interface Message {
  role: "user" | "assistant";
  content: string;
}

export interface ClaudeResult {
  text: string;
  usage: TokenUsage;
  stopReason: string | null;
}

const ApiResponse = z.looseObject({
  content: z.array(z.looseObject({ type: z.string() })),
  stop_reason: z.string().nullable(),
  usage: z.looseObject({
    input_tokens: z.number(),
    output_tokens: z.number(),
    cache_creation_input_tokens: z.number().nullish(),
    cache_read_input_tokens: z.number().nullish(),
  }),
});
const TextBlock = z.object({ type: z.literal("text"), text: z.string() });
const ErrorBody = z.object({ error: z.object({ message: z.string() }) });

export async function callClaude(a: {
  model: ModelId;
  effort: Effort;
  system: Array<SystemBlock>;
  messages: Array<Message>;
}): Promise<ClaudeResult> {
  const key = env.ANTHROPIC_API_KEY;
  if (!key) {
    throw new ClaudeError("ANTHROPIC_API_KEY が設定されていません");
  }
  let res: Response;
  try {
    // No temperature (rejected by this API version) and no thinking (adaptive by default).
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2026-10-21",
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(280_000),
      body: JSON.stringify({
        model: a.model,
        max_tokens: MAX_OUTPUT_TOKENS,
        system: a.system,
        messages: a.messages,
        output_config: { effort: a.effort },
      }),
    });
  } catch {
    throw new ClaudeError("Claude API に接続できませんでした");
  }
  if (!res.ok) {
    const body = ErrorBody.safeParse(await res.json().catch(() => null));
    throw new ClaudeError(
      `Claude API エラー (${res.status}): ${body.success ? body.data.error.message : res.statusText}`,
    );
  }
  const data = ApiResponse.parse(await res.json());
  const u = data.usage;
  return {
    text: data.content
      .map((b) => TextBlock.safeParse(b))
      .flatMap((r) => (r.success ? [r.data.text] : []))
      .join(""),
    usage: {
      input: u.input_tokens,
      output: u.output_tokens,
      cacheWrite: u.cache_creation_input_tokens ?? 0,
      cacheRead: u.cache_read_input_tokens ?? 0,
    },
    stopReason: data.stop_reason,
  };
}

/** Runs a Claude task, turning ClaudeError into a 422 whose message the page shows. */
export async function asHttp<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof BudgetError) {
      throw new HTTPException(429, { message: error.message });
    }
    if (error instanceof ClaudeError) {
      throw new HTTPException(422, { message: error.message });
    }
    throw error;
  }
}
