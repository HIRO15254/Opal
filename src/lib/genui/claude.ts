// Server only: calls the Claude Messages API with the Worker's fetch.
import { env } from "void/env";
import { z } from "zod";
import type { Effort, ModelId, Source, TokenUsage } from "./models";
import { MAX_OUTPUT_TOKENS, WEB_LIMITS } from "./models";
import type { SystemBlock } from "./prompt";

/** A failure shown to the user as is (Japanese). `usage` is what was spent before it failed. */
export class EditError extends Error {
  constructor(
    message: string,
    readonly usage?: TokenUsage,
  ) {
    super(message);
  }
}

export interface Message {
  role: "user" | "assistant";
  content: string | Array<unknown>;
}

export interface ClaudeResult {
  text: string;
  usage: TokenUsage;
  stopReason: string | null;
  sources: Array<Source>;
}

const MAX_REQUESTS = 4; // the first request plus pause_turn continuations
const MAX_SOURCES = 10;

const Block = z.looseObject({ type: z.string() });
const ApiResponse = z.looseObject({
  content: z.array(Block),
  stop_reason: z.string().nullable(),
  usage: z.looseObject({
    input_tokens: z.number(),
    output_tokens: z.number(),
    cache_creation_input_tokens: z.number().nullish(),
    cache_read_input_tokens: z.number().nullish(),
    server_tool_use: z
      .looseObject({
        web_search_requests: z.number().nullish(),
        web_fetch_requests: z.number().nullish(),
      })
      .nullish(),
  }),
});
const TextBlock = z.object({ type: z.literal("text"), text: z.string() });
const SearchItem = z.looseObject({ url: z.string().optional(), title: z.string().optional() });
const SearchResult = z.object({
  type: z.literal("web_search_tool_result"),
  // An error object instead of results when the search failed.
  content: z.union([
    z.array(SearchItem),
    z.looseObject({}).transform((): Array<z.infer<typeof SearchItem>> => []),
  ]),
});
const FetchResult = z.object({
  type: z.literal("web_fetch_tool_result"),
  content: z.looseObject({
    url: z.string().optional(),
    content: z.looseObject({ title: z.string().nullish() }).optional(),
  }),
});
const ErrorBody = z.object({ error: z.object({ message: z.string() }) });

// Basic versions (no dynamic filtering), so no code-execution container has to be passed along.
const WEB_TOOLS = [
  {
    type: "web_search_20250305",
    name: "web_search",
    max_uses: WEB_LIMITS.searches,
    user_location: { type: "approximate", country: "JP", timezone: "Asia/Tokyo" },
  },
  {
    type: "web_fetch_20250910",
    name: "web_fetch",
    max_uses: WEB_LIMITS.fetches,
    max_content_tokens: WEB_LIMITS.fetchTokens,
  },
] as const;

interface RequestBody {
  model: ModelId;
  max_tokens: number;
  system: Array<SystemBlock>;
  messages: Array<Message>;
  output_config: { effort: Effort };
  tools?: typeof WEB_TOOLS;
}

export async function callClaude(a: {
  model: ModelId;
  effort: Effort;
  system: Array<SystemBlock>;
  messages: Array<Message>;
  web: boolean;
}): Promise<ClaudeResult> {
  const key = env.ANTHROPIC_API_KEY;
  if (!key) {
    throw new EditError("ANTHROPIC_API_KEY が設定されていません");
  }
  const usage: TokenUsage = {
    input: 0,
    output: 0,
    cacheWrite: 0,
    cacheRead: 0,
    webSearches: 0,
    webFetches: 0,
  };
  const sources = new Map<string, Source>();
  const texts: Array<string> = [];
  const messages = [...a.messages];

  for (let i = 0; i < MAX_REQUESTS; i++) {
    // No temperature (rejected by this API version) and no thinking (adaptive by default).
    const body: RequestBody = {
      model: a.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: a.system,
      messages,
      output_config: { effort: a.effort },
    };
    if (a.web) {
      body.tools = WEB_TOOLS;
    }
    let res: Response;
    try {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": key,
          "anthropic-version": "2026-10-21",
          "content-type": "application/json",
        },
        signal: AbortSignal.timeout(120_000),
        body: JSON.stringify(body),
      });
    } catch {
      throw new EditError("Claude API に接続できませんでした", usage);
    }
    if (!res.ok) {
      const body = ErrorBody.safeParse(await res.json().catch(() => null));
      throw new EditError(
        `Claude API エラー (${res.status}): ${body.success ? body.data.error.message : res.statusText}`,
        usage,
      );
    }
    const data = ApiResponse.parse(await res.json());
    const u = data.usage;
    usage.input += u.input_tokens;
    usage.output += u.output_tokens;
    usage.cacheWrite += u.cache_creation_input_tokens ?? 0;
    usage.cacheRead += u.cache_read_input_tokens ?? 0;
    usage.webSearches += u.server_tool_use?.web_search_requests ?? 0;
    usage.webFetches += u.server_tool_use?.web_fetch_requests ?? 0;

    // Cited text arrives split into several blocks inside one line, so join without separators.
    texts.push(
      data.content
        .map((b) => TextBlock.safeParse(b))
        .flatMap((r) => (r.success ? [r.data.text] : []))
        .join(""),
    );
    for (const b of data.content) {
      const search = SearchResult.safeParse(b);
      if (search.success) {
        for (const item of search.data.content) {
          if (item.url) {
            addSource(sources, item.url, item.title ?? item.url);
          }
        }
      }
      const fetched = FetchResult.safeParse(b);
      if (fetched.success && fetched.data.content.url) {
        const url = fetched.data.content.url;
        addSource(sources, url, fetched.data.content.content?.title ?? url);
      }
    }

    if (data.stop_reason !== "pause_turn") {
      return {
        text: texts.join("\n"),
        usage,
        stopReason: data.stop_reason,
        sources: [...sources.values()],
      };
    }
    messages.push({ role: "assistant", content: data.content });
  }
  throw new EditError("Web の処理が長すぎるため中断しました", usage);
}

function addSource(sources: Map<string, Source>, url: string, title: string) {
  if (/^https?:\/\//.test(url) && !sources.has(url) && sources.size < MAX_SOURCES) {
    sources.set(url, { url, title });
  }
}
