// Server only: reads db/schema. Do not import from pages/*.tsx.
import { userTable } from "@auth-schema";
import { genuiPreferences, genuiUsage, uiDocs, uiDocVersions } from "@schema";
import { and, asc, count, db, desc, eq, gte, or, sql, sum } from "void/db";
import type { Visibility } from "./access";
import type { DocKind, DocSpec, PartDef } from "./doc";
import type { Source, TokenUsage } from "./models";
import { MONTHLY_BUDGET_USD } from "./models";

export interface DocSummary {
  id: number;
  kind: DocKind;
  title: string;
  description: string;
  ownerId: string;
  ownerName: string;
  visibility: Visibility;
  updatedAt: string;
}

export interface Doc extends DocSummary {
  spec: DocSpec;
}

export interface VersionRow {
  id: number;
  note: string;
  model: string | null;
  costUsd: number | null;
  sources: Array<Source> | null;
  createdAt: string;
}

export interface UsageRow {
  model: string;
  effort: string;
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
  webSearches: number;
  webFetches: number;
  costUsd: number;
  ok: boolean;
  error: string | null;
  createdAt: string;
}

export interface UsageSummary {
  /** Estimated spend of all users this month (UTC). */
  monthCost: number;
  monthCount: number;
  budget: number;
  /** The user's latest call. */
  last: UsageRow | null;
}

export interface MonthUsage {
  month: string;
  model: string;
  count: number;
  webSearches: number;
  costUsd: number;
}

const toVisibility = (v: string): Visibility => (v === "public" ? "public" : "private");
const toKind = (v: string): DocKind => (v === "part" ? "part" : "view");

const summaryColumns = {
  id: uiDocs.id,
  kind: uiDocs.kind,
  title: uiDocs.title,
  description: uiDocs.description,
  ownerId: uiDocs.ownerId,
  ownerName: userTable.name,
  visibility: uiDocs.visibility,
  updatedAt: uiDocs.updatedAt,
};

function toSummary<T extends { kind: string; visibility: string }>(r: T) {
  return { ...r, kind: toKind(r.kind), visibility: toVisibility(r.visibility) };
}

/** The viewer's docs and public ones: the viewer's first, each by id. */
export async function listDocs(kind: DocKind, viewerId: string): Promise<Array<DocSummary>> {
  const rows = await db
    .select(summaryColumns)
    .from(uiDocs)
    .innerJoin(userTable, eq(uiDocs.ownerId, userTable.id))
    .where(
      and(eq(uiDocs.kind, kind), or(eq(uiDocs.ownerId, viewerId), eq(uiDocs.visibility, "public"))),
    )
    .orderBy(sql`${uiDocs.ownerId} <> ${viewerId}`, asc(uiDocs.id));
  return rows.map(toSummary);
}

export interface NavCandidate {
  id: number;
  title: string;
  ownerId: string;
  ownerEmail: string;
  visibility: Visibility;
}

/** Views the sidebar may show: the viewer's and public ones (policy.ts narrows them). */
export async function listNavCandidates(viewerId: string): Promise<Array<NavCandidate>> {
  const rows = await db
    .select({
      id: uiDocs.id,
      title: uiDocs.title,
      ownerId: uiDocs.ownerId,
      ownerEmail: userTable.email,
      visibility: uiDocs.visibility,
    })
    .from(uiDocs)
    .innerJoin(userTable, eq(uiDocs.ownerId, userTable.id))
    .where(
      and(
        eq(uiDocs.kind, "view"),
        or(eq(uiDocs.ownerId, viewerId), eq(uiDocs.visibility, "public")),
      ),
    )
    .orderBy(asc(uiDocs.id));
  return rows.map((r) => ({ ...r, visibility: toVisibility(r.visibility) }));
}

export async function getDoc(kind: DocKind, id: number): Promise<Doc | null> {
  if (!Number.isInteger(id)) {
    return null;
  }
  const [row] = await db
    .select({ ...summaryColumns, spec: uiDocs.spec })
    .from(uiDocs)
    .innerJoin(userTable, eq(uiDocs.ownerId, userTable.id))
    .where(and(eq(uiDocs.id, id), eq(uiDocs.kind, kind)));
  return row ? toSummary(row) : null;
}

export async function findViewByTitle(
  ownerId: string,
  title: string,
): Promise<{ id: number } | null> {
  const [row] = await db
    .select({ id: uiDocs.id })
    .from(uiDocs)
    .where(and(eq(uiDocs.kind, "view"), eq(uiDocs.ownerId, ownerId), eq(uiDocs.title, title)));
  return row ?? null;
}

export async function findPartByName(name: string): Promise<{ id: number } | null> {
  const [row] = await db
    .select({ id: uiDocs.id })
    .from(uiDocs)
    .where(and(eq(uiDocs.kind, "part"), eq(uiDocs.title, name)));
  return row ?? null;
}

/** Every part of every user, by name. */
export async function loadAllParts(): Promise<Map<string, PartDef>> {
  const rows = await db
    .select({
      id: uiDocs.id,
      name: uiDocs.title,
      description: uiDocs.description,
      ownerId: uiDocs.ownerId,
      visibility: uiDocs.visibility,
      spec: uiDocs.spec,
    })
    .from(uiDocs)
    .where(eq(uiDocs.kind, "part"));
  return new Map(rows.map((r) => [r.name, { ...r, visibility: toVisibility(r.visibility) }]));
}

/**
 * Docs whose spec has an element of type `name`. Specs are stored as compact JSON, so the text
 * match narrows the candidates; callers confirm with usesPart.
 */
export async function findUsers(name: string): Promise<Array<Doc>> {
  const rows = await db
    .select({ ...summaryColumns, spec: uiDocs.spec })
    .from(uiDocs)
    .innerJoin(userTable, eq(uiDocs.ownerId, userTable.id))
    .where(sql`instr(${uiDocs.spec}, ${`"type":${JSON.stringify(name)}`}) > 0`);
  return rows.map(toSummary);
}

interface VersionInput {
  note: string;
  model: string | null;
  costUsd: number | null;
  sources: Array<Source> | null;
  userId: string;
}

export async function createDoc(
  v: VersionInput & {
    kind: DocKind;
    title: string;
    description: string;
    ownerId: string;
    visibility: Visibility;
    spec: DocSpec;
  },
): Promise<number> {
  const [row] = await db
    .insert(uiDocs)
    .values({
      kind: v.kind,
      title: v.title,
      description: v.description,
      ownerId: v.ownerId,
      visibility: v.visibility,
      spec: v.spec,
    })
    .returning({ id: uiDocs.id });
  if (!row) {
    throw new Error("ui_docs insert returned no row");
  }
  await db.insert(uiDocVersions).values({
    docId: row.id,
    spec: v.spec,
    note: v.note,
    model: v.model,
    costUsd: v.costUsd,
    sources: v.sources,
    userId: v.userId,
  });
  return row.id;
}

export async function saveVersion(docId: number, spec: DocSpec, v: VersionInput): Promise<void> {
  await db.batch([
    db
      .update(uiDocs)
      .set({ spec, updatedAt: sql`(datetime('now'))` })
      .where(eq(uiDocs.id, docId)),
    db.insert(uiDocVersions).values({
      docId,
      spec,
      note: v.note,
      model: v.model,
      costUsd: v.costUsd,
      sources: v.sources,
      userId: v.userId,
    }),
  ]);
}

export async function renameDoc(id: number, title: string): Promise<void> {
  await db.update(uiDocs).set({ title }).where(eq(uiDocs.id, id));
}

export async function describeDoc(id: number, description: string): Promise<void> {
  await db.update(uiDocs).set({ description }).where(eq(uiDocs.id, id));
}

export async function setVisibility(id: number, visibility: Visibility): Promise<void> {
  await db.update(uiDocs).set({ visibility }).where(eq(uiDocs.id, id));
}

export async function deleteDoc(id: number): Promise<void> {
  await db.delete(uiDocs).where(eq(uiDocs.id, id));
}

/** Newest first, at most 30. */
export function listVersions(docId: number): Promise<Array<VersionRow>> {
  return db
    .select({
      id: uiDocVersions.id,
      note: uiDocVersions.note,
      model: uiDocVersions.model,
      costUsd: uiDocVersions.costUsd,
      sources: uiDocVersions.sources,
      createdAt: uiDocVersions.createdAt,
    })
    .from(uiDocVersions)
    .where(eq(uiDocVersions.docId, docId))
    .orderBy(desc(uiDocVersions.id))
    .limit(30);
}

export async function getVersion(
  docId: number,
  versionId: number,
): Promise<{ spec: DocSpec; createdAt: string } | null> {
  const [row] = await db
    .select({ spec: uiDocVersions.spec, createdAt: uiDocVersions.createdAt })
    .from(uiDocVersions)
    .where(and(eq(uiDocVersions.docId, docId), eq(uiDocVersions.id, versionId)));
  return row ?? null;
}

export async function recordUsage(v: {
  userId: string;
  docId: number | null;
  model: string;
  effort: string;
  usage: TokenUsage;
  costUsd: number;
  ok: boolean;
  error: string | null;
}): Promise<void> {
  await db.insert(genuiUsage).values({
    userId: v.userId,
    docId: v.docId,
    model: v.model,
    effort: v.effort,
    inputTokens: v.usage.input,
    outputTokens: v.usage.output,
    cacheWriteTokens: v.usage.cacheWrite,
    cacheReadTokens: v.usage.cacheRead,
    webSearches: v.usage.webSearches,
    webFetches: v.usage.webFetches,
    costUsd: v.costUsd,
    ok: v.ok,
    error: v.error,
  });
}

/** created_at is UTC "YYYY-MM-DD HH:MM:SS". */
const monthStart = (now: Date) => `${now.toISOString().slice(0, 7)}-01 00:00:00`;

/** Estimated spend of all users this month (UTC). */
export async function monthCostUsd(now = new Date()): Promise<number> {
  const [row] = await db
    .select({ total: sum(genuiUsage.costUsd) })
    .from(genuiUsage)
    .where(gte(genuiUsage.createdAt, monthStart(now)));
  return Number(row?.total ?? 0);
}

export async function usageSummary(userId: string, now = new Date()): Promise<UsageSummary> {
  const [month] = await db
    .select({ total: sum(genuiUsage.costUsd), n: count() })
    .from(genuiUsage)
    .where(gte(genuiUsage.createdAt, monthStart(now)));
  const [last] = await db
    .select({
      model: genuiUsage.model,
      effort: genuiUsage.effort,
      input: genuiUsage.inputTokens,
      output: genuiUsage.outputTokens,
      cacheWrite: genuiUsage.cacheWriteTokens,
      cacheRead: genuiUsage.cacheReadTokens,
      webSearches: genuiUsage.webSearches,
      webFetches: genuiUsage.webFetches,
      costUsd: genuiUsage.costUsd,
      ok: genuiUsage.ok,
      error: genuiUsage.error,
      createdAt: genuiUsage.createdAt,
    })
    .from(genuiUsage)
    .where(eq(genuiUsage.userId, userId))
    .orderBy(desc(genuiUsage.id))
    .limit(1);
  return {
    monthCost: Number(month?.total ?? 0),
    monthCount: month?.n ?? 0,
    budget: MONTHLY_BUDGET_USD,
    last: last ?? null,
  };
}

/** Model and effort of the user's latest call. */
export async function lastChoice(
  userId: string,
): Promise<{ model: string; effort: string } | null> {
  const [row] = await db
    .select({ model: genuiUsage.model, effort: genuiUsage.effort })
    .from(genuiUsage)
    .where(eq(genuiUsage.userId, userId))
    .orderBy(desc(genuiUsage.id))
    .limit(1);
  return row ?? null;
}

/** By month and model, the latest 6 months first. */
export async function usageByMonth(): Promise<Array<MonthUsage>> {
  const month = sql<string>`substr(${genuiUsage.createdAt}, 1, 7)`;
  const rows = await db
    .select({
      month,
      model: genuiUsage.model,
      count: count(),
      webSearches: sum(genuiUsage.webSearches),
      costUsd: sum(genuiUsage.costUsd),
    })
    .from(genuiUsage)
    .groupBy(month, genuiUsage.model)
    .orderBy(desc(month), asc(genuiUsage.model));
  const months = new Set([...new Set(rows.map((r) => r.month))].slice(0, 6));
  return rows
    .filter((r) => months.has(r.month))
    .map((r) => ({
      ...r,
      webSearches: Number(r.webSearches ?? 0),
      costUsd: Number(r.costUsd ?? 0),
    }));
}

export async function getInstructions(userId: string): Promise<string> {
  const [row] = await db
    .select({ instructions: genuiPreferences.instructions })
    .from(genuiPreferences)
    .where(eq(genuiPreferences.userId, userId));
  return row?.instructions ?? "";
}

export async function saveInstructions(userId: string, instructions: string): Promise<void> {
  await db
    .insert(genuiPreferences)
    .values({ userId, instructions })
    .onConflictDoUpdate({
      target: genuiPreferences.userId,
      set: { instructions, updatedAt: sql`(datetime('now'))` },
    });
}
