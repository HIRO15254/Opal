// Server only: editing views and parts with Claude, and the checks around it.
import { HTTPException } from "hono/http-exception";
import type { AuthUser } from "void/auth";
import { z } from "zod";
import { listTournaments } from "../tournament-list";
import type { Message } from "./claude";
import { callClaude, EditError } from "./claude";
import type { DocSpec, PartDef, StoredDoc } from "./doc";
import { applyPatches, checkStoredDoc, partsFor, SLOT, usesPart } from "./doc";
import type { Effort, ModelId, Source, TokenUsage } from "./models";
import {
  costUsd,
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  EFFORTS,
  MODEL_IDS,
  MONTHLY_BUDGET_USD,
  usdText,
} from "./models";
import { canUseWeb } from "./policy";
import { buildEditPrompt, buildRetryPrompt, buildSystemPrompt } from "./prompt";
import type { GenuiState } from "./state";
import { buildGenuiState } from "./state";
import type { Doc, UsageSummary, VersionRow } from "./store";
import {
  findUsers,
  getInstructions,
  lastChoice,
  listVersions,
  loadAllParts,
  monthCostUsd,
  recordUsage,
  usageSummary,
} from "./store";

export async function loadGenuiState(userId: string): Promise<GenuiState> {
  return buildGenuiState(await listTournaments(userId));
}

export interface ChatDefaults {
  model: ModelId;
  effort: Effort;
}

/** The model and effort of the user's latest call, so the chat keeps the last choice. */
export async function chatDefaults(userId: string): Promise<ChatDefaults> {
  const last = await lastChoice(userId);
  const model = MODEL_IDS.find((m) => m === last?.model) ?? DEFAULT_MODEL;
  const effort = EFFORTS.find((e) => e === last?.effort) ?? DEFAULT_EFFORT;
  return { model, effort };
}

export interface ChatInfo {
  versions: Array<VersionRow>;
  usage: UsageSummary;
  defaults: ChatDefaults;
  /** May tick "Web を使う". */
  web: boolean;
  hasInstructions: boolean;
}

export async function chatInfo(user: AuthUser, docId: number): Promise<ChatInfo> {
  return {
    versions: await listVersions(docId),
    usage: await usageSummary(user.id),
    defaults: await chatDefaults(user.id),
    web: canUseWeb(user),
    hasInstructions: (await getInstructions(user.id)) !== "",
  };
}

/** Docs that use part `name`, directly or through other parts (any owner). */
export async function findDependents(name: string): Promise<Array<Doc>> {
  const all = await loadAllParts();
  const found = new Map<number, Doc>();
  const queue = [name];
  const searched = new Set<string>();
  for (let n = queue.shift(); n !== undefined; n = queue.shift()) {
    if (searched.has(n)) {
      continue;
    }
    searched.add(n);
    for (const d of await findUsers(n)) {
      if (found.has(d.id) || (d.kind === "part" && d.title === name)) {
        continue;
      }
      if (usesPart(d.spec, name, all)) {
        found.set(d.id, d);
        if (d.kind === "part") {
          queue.push(d.title);
        }
      }
    }
  }
  return [...found.values()];
}

/**
 * Problems a part change causes in the docs that use it. `next` is the part after the change,
 * null when deleted. Other users' docs are labelled without their titles.
 */
export async function dependentIssues(change: {
  name: string;
  next: PartDef | null;
  actorId: string;
}): Promise<Array<string>> {
  const all = await loadAllParts();
  if (change.next) {
    all.set(change.name, change.next);
  } else {
    all.delete(change.name);
  }
  const issues: Array<string> = [];
  for (const d of await findDependents(change.name)) {
    const mine = d.ownerId === change.actorId;
    const label =
      d.kind === "view"
        ? mine
          ? `[view "${d.title}"] `
          : "[他のユーザーのビュー] "
        : mine
          ? `[part ${d.title}] `
          : "[他のユーザーのパーツ] ";
    for (const i of checkStoredDoc(d, all)) {
      issues.push(label + i);
    }
  }
  return issues;
}

const MAX_ATTEMPTS = 2;

/** Throws when this month's budget, shared by every Claude call of the app, is spent. */
export async function assertBudget(): Promise<void> {
  const spent = await monthCostUsd();
  if (spent >= MONTHLY_BUDGET_USD) {
    throw new EditError(
      `今月の上限 ${usdText(MONTHLY_BUDGET_USD)} に達しました（使用額 ${usdText(spent)}）`,
    );
  }
}

/** Asks Claude for patches, validates them and retries once. Throws EditError; saves nothing. */
export async function generateDoc(a: {
  doc: StoredDoc;
  request: string;
  model: ModelId;
  effort: Effort;
  web: boolean;
  userId: string;
  docId: number | null;
  all: Map<string, PartDef>;
  extraCheck?: (spec: DocSpec) => Promise<Array<string>>;
}): Promise<{ spec: DocSpec; costUsd: number; sources: Array<Source> }> {
  await assertBudget();
  const { doc } = a;
  const self = doc.kind === "part" ? doc.title : undefined;
  const parts = [...partsFor(doc.ownerId, a.all).values()].filter(
    (p) =>
      p.name !== self &&
      (doc.kind === "view" || doc.visibility === "private" || p.visibility === "public"),
  );
  const system = buildSystemPrompt({
    kind: doc.kind,
    parts: parts.map((p) => ({
      name: p.name,
      description: p.description,
      params: p.spec.params ?? {},
      acceptsChildren: Object.values(p.spec.elements).some((e) => e.type === SLOT),
    })),
    self,
    web: a.web,
    instructions: await getInstructions(a.userId),
  });
  const messages: Array<Message> = [
    { role: "user", content: buildEditPrompt(doc.spec, a.request) },
  ];

  const record = (usage: TokenUsage, cost: number, ok: boolean, error: string | null) =>
    recordUsage({
      userId: a.userId,
      docId: a.docId,
      model: a.model,
      effort: a.effort,
      usage,
      costUsd: cost,
      ok,
      error,
    });

  let total = 0;
  const sources = new Map<string, Source>();
  for (let attempt = 1; ; attempt++) {
    let result;
    try {
      result = await callClaude({ model: a.model, effort: a.effort, system, messages, web: a.web });
    } catch (error) {
      if (error instanceof EditError && error.usage) {
        await record(error.usage, costUsd(a.model, error.usage), false, error.message);
      }
      throw error;
    }
    const cost = costUsd(a.model, result.usage);
    total += cost;
    for (const s of result.sources) {
      sources.set(s.url, s);
    }
    if (result.stopReason === "max_tokens") {
      await record(result.usage, cost, false, "max_tokens");
      throw new EditError(
        `出力が上限に達しました。指示を小さく分けてください（費用 ${usdText(total)}）`,
      );
    }
    const applied = applyPatches(doc.spec, result.text, doc.kind);
    if (applied.count === 0 && applied.issues.length === 0) {
      await record(result.usage, cost, false, "no patches");
      throw new EditError(`変更が出力されませんでした: 「${result.text.trim().slice(0, 200)}」`);
    }
    const issues =
      applied.issues.length > 0
        ? applied.issues
        : [
            ...checkStoredDoc({ ...doc, spec: applied.doc }, a.all),
            ...((await a.extraCheck?.(applied.doc)) ?? []),
          ];
    await record(result.usage, cost, issues.length === 0, issues[0] ?? null);
    if (issues.length === 0) {
      return { spec: applied.doc, costUsd: total, sources: [...sources.values()] };
    }
    if (attempt >= MAX_ATTEMPTS) {
      throw new EditError(
        `検証エラーのため保存しませんでした（費用 ${usdText(total)}）\n- ${issues.slice(0, 5).join("\n- ")}`,
      );
    }
    // Tool blocks are not sent back: the retry only needs the text and the errors.
    messages.push(
      { role: "assistant", content: result.text },
      { role: "user", content: buildRetryPrompt(issues) },
    );
  }
}

/** Runs an edit, turning EditError into a 422 whose message the page shows. */
export async function asHttp<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof EditError) {
      throw new HTTPException(422, { message: error.message });
    }
    throw error;
  }
}

export const MODEL_FIELDS = {
  model: z.enum(MODEL_IDS),
  effort: z.enum(EFFORTS),
  web: z.boolean(),
};
