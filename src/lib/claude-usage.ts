// Server only: reads db/schema. One row per Claude call, for the monthly budget and Settings.
import { claudeUsage } from "@schema";
import { asc, count, db, desc, gte, sql, sum } from "void/db";
import { ClaudeError } from "./claude";
import type { TokenUsage } from "./claude-models";
import { MONTHLY_BUDGET_USD, usdText } from "./claude-models";

export interface MonthUsage {
  month: string;
  model: string;
  count: number;
  costUsd: number;
}

export async function recordUsage(v: {
  userId: string;
  model: string;
  effort: string;
  usage: TokenUsage;
  costUsd: number;
  ok: boolean;
  error: string | null;
}): Promise<void> {
  await db.insert(claudeUsage).values({
    userId: v.userId,
    model: v.model,
    effort: v.effort,
    inputTokens: v.usage.input,
    outputTokens: v.usage.output,
    cacheWriteTokens: v.usage.cacheWrite,
    cacheReadTokens: v.usage.cacheRead,
    costUsd: v.costUsd,
    ok: v.ok,
    error: v.error,
  });
}

/** created_at is UTC "YYYY-MM-DD HH:MM:SS". */
const monthStart = (now: Date) => `${now.toISOString().slice(0, 7)}-01 00:00:00`;

/** Throws when this month's budget (UTC), shared by every Claude call of the app, is spent. */
export async function assertBudget(now = new Date()): Promise<void> {
  const [row] = await db
    .select({ total: sum(claudeUsage.costUsd) })
    .from(claudeUsage)
    .where(gte(claudeUsage.createdAt, monthStart(now)));
  const spent = Number(row?.total ?? 0);
  if (spent >= MONTHLY_BUDGET_USD) {
    throw new ClaudeError(
      `今月の上限 ${usdText(MONTHLY_BUDGET_USD)} に達しました（使用額 ${usdText(spent)}）`,
    );
  }
}

/** By month and model, the latest 6 months first. */
export async function usageByMonth(): Promise<Array<MonthUsage>> {
  const month = sql<string>`substr(${claudeUsage.createdAt}, 1, 7)`;
  const rows = await db
    .select({ month, model: claudeUsage.model, count: count(), costUsd: sum(claudeUsage.costUsd) })
    .from(claudeUsage)
    .groupBy(month, claudeUsage.model)
    .orderBy(desc(month), asc(claudeUsage.model));
  const months = new Set([...new Set(rows.map((r) => r.month))].slice(0, 6));
  return rows
    .filter((r) => months.has(r.month))
    .map((r) => ({ ...r, costUsd: Number(r.costUsd ?? 0) }));
}
