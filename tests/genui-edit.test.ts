import { z } from "zod";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { StoredDoc } from "../src/lib/genui/doc";
import { SEED_VIEW } from "../src/lib/genui/doc";
import { generateDoc } from "../src/lib/genui/edit";
import type { recordUsage } from "../src/lib/genui/store";

// generateDoc reads D1 through store.ts; tests replace it (no Worker, no D1, no network).
const store = vi.hoisted(() => ({
  recordUsage: vi.fn<typeof recordUsage>(),
  monthCostUsd: vi.fn(),
  getInstructions: vi.fn(),
  findUsers: vi.fn(),
  lastChoice: vi.fn(),
  listVersions: vi.fn(),
  loadAllParts: vi.fn(),
  usageSummary: vi.fn(),
  listNavCandidates: vi.fn(),
}));
vi.mock("void/env", () => ({ env: { ANTHROPIC_API_KEY: "test-key" } }));
vi.mock("void/db", () => ({}));
vi.mock("@schema", () => ({}));
vi.mock("void/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("../src/lib/genui/store", () => store);
vi.mock("../src/lib/tournament-list", () => ({ listTournaments: vi.fn() }));

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
vi.stubGlobal("fetch", fetchMock);

const TITLE = JSON.stringify({
  op: "add",
  path: "/elements/title",
  value: { type: "Title", props: { text: "Hello" }, children: [] },
});
const LINK = JSON.stringify({ op: "add", path: "/elements/page/children/-", value: "title" });
const BROKEN = JSON.stringify({ op: "add", path: "/elements/page/children/-", value: "missing" });

const usage = {
  input_tokens: 1000,
  output_tokens: 500,
  cache_creation_input_tokens: 3000,
  cache_read_input_tokens: 0,
};

interface ReplyExtra {
  stop_reason?: string;
  usage?: typeof usage & { server_tool_use?: { web_search_requests: number } };
}

function reply(content: Array<unknown>, extra: ReplyExtra = {}) {
  return new Response(JSON.stringify({ content, stop_reason: "end_turn", usage, ...extra }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}
const text = (t: string) => reply([{ type: "text", text: t }]);

const doc: StoredDoc = {
  kind: "view",
  title: "Test",
  ownerId: "u1",
  visibility: "private",
  spec: SEED_VIEW,
};
const run = (over: Partial<Parameters<typeof generateDoc>[0]> = {}) =>
  generateDoc({
    doc,
    request: "見出しを付けて",
    model: "claude-sonnet-5-5",
    effort: "low",
    web: false,
    userId: "u1",
    docId: 7,
    all: new Map(),
    ...over,
  });

const SentBody = z.object({
  model: z.string(),
  output_config: z.object({ effort: z.string() }),
  tools: z.array(z.object({ type: z.string(), max_uses: z.number() })).optional(),
  system: z.array(z.object({ text: z.string(), cache_control: z.json().optional() })),
  messages: z.array(z.object({ role: z.string(), content: z.json() })),
});

function requestBody(call: number) {
  const init = fetchMock.mock.calls[call]?.[1];
  return SentBody.parse(JSON.parse(String(init?.body)));
}

beforeEach(() => {
  fetchMock.mockReset();
  store.recordUsage.mockReset();
  store.monthCostUsd.mockResolvedValue(0);
  store.getInstructions.mockResolvedValue("");
});

describe("generateDoc", () => {
  it("applies valid patches with one call and records the cost", async () => {
    fetchMock.mockResolvedValueOnce(text(`${TITLE}\n${LINK}`));
    const r = await run();
    expect(r.spec.elements.page?.children).toEqual(["title"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.recordUsage).toHaveBeenCalledTimes(1);
    expect(store.recordUsage.mock.calls[0]?.[0]).toMatchObject({ ok: true, docId: 7 });
    expect(store.recordUsage.mock.calls[0]?.[0].costUsd).toBeCloseTo(0.0145, 10);

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(new Headers(init?.headers).get("anthropic-version")).toBe("2026-10-21");
    const body = requestBody(0);
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.output_config).toEqual({ effort: "low" });
    expect(body.system).toHaveLength(1);
    expect(body.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("tools");
  });

  it("puts the user's instructions in the second system block", async () => {
    store.getInstructions.mockResolvedValue("見出しは英語で書く");
    fetchMock.mockResolvedValueOnce(text(`${TITLE}\n${LINK}`));
    await run();
    const system = requestBody(0).system;
    expect(system).toHaveLength(2);
    expect(system[1].cache_control).toEqual({ type: "ephemeral" });
    expect(system[1].text).toContain("USER PREFERENCES");
    expect(system[1].text).toContain("見出しは英語で書く");
  });

  it("sends web tools and continues after pause_turn", async () => {
    const first = [
      { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "IMP" } },
      {
        type: "web_search_tool_result",
        tool_use_id: "s1",
        content: [{ type: "web_search_result", url: "https://example.com/imp", title: "IMP" }],
      },
    ];
    fetchMock
      .mockResolvedValueOnce(
        reply(first, {
          stop_reason: "pause_turn",
          usage: { ...usage, server_tool_use: { web_search_requests: 1 } },
        }),
      )
      .mockResolvedValueOnce(text(`${TITLE}\n${LINK}`));
    const r = await run({ web: true });

    const body = requestBody(0);
    expect(body.tools?.map((t) => t.type)).toEqual(["web_search_20250305", "web_fetch_20250910"]);
    expect(body.tools?.[0]?.max_uses).toBe(3);
    expect(body.system.at(-1)?.text).toContain("WEB TOOLS");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = requestBody(1).messages;
    expect(second.at(-1)).toEqual({ role: "assistant", content: first });
    expect(r.sources).toEqual([{ url: "https://example.com/imp", title: "IMP" }]);
    // Two responses' tokens plus one $0.01 search.
    expect(r.costUsd).toBeCloseTo(0.0145 * 2 + 0.01, 10);
    expect(store.recordUsage.mock.calls[0]?.[0].usage).toMatchObject({
      input: 2000,
      webSearches: 1,
    });
  });

  it("retries once with the errors and applies the retry to the original doc", async () => {
    fetchMock.mockResolvedValueOnce(text(BROKEN)).mockResolvedValueOnce(text(`${TITLE}\n${LINK}`));
    const r = await run();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const messages = requestBody(1).messages;
    expect(messages).toHaveLength(3);
    expect(messages[2]?.role).toBe("user");
    expect(messages[2]?.content).toContain("missing");
    expect(r.spec.elements.page?.children).toEqual(["title"]);
    expect(r.costUsd).toBeCloseTo(0.0145 * 2, 10);
  });

  it("gives up after two invalid answers", async () => {
    fetchMock.mockResolvedValueOnce(text(BROKEN)).mockResolvedValueOnce(text(BROKEN));
    await expect(run()).rejects.toThrow("検証エラー");
    expect(store.recordUsage).toHaveBeenCalledTimes(2);
    expect(store.recordUsage.mock.calls.map((c) => c[0].ok)).toEqual([false, false]);
  });

  it("stops before calling Claude when the monthly budget is used up", async () => {
    store.monthCostUsd.mockResolvedValue(30);
    await expect(run()).rejects.toThrow("上限");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
