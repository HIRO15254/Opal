// Server only: reads db/schema. Do not import from pages/*.tsx.
import { apiTokens } from "@schema";
import { and, count, db, desc, eq, sql } from "void/db";
import { generateToken, hashToken, TOKEN_LIMIT } from "./api-token";

export function listApiTokens(userId: string) {
  return db
    .select({
      id: apiTokens.id,
      name: apiTokens.name,
      hint: apiTokens.hint,
      createdAt: apiTokens.createdAt,
      lastUsedAt: apiTokens.lastUsedAt,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.id));
}

/** Create a token and return it in plain text. Null when the user already holds TOKEN_LIMIT. */
export async function createApiToken(userId: string, name: string): Promise<string | null> {
  const [row] = await db.select({ n: count() }).from(apiTokens).where(eq(apiTokens.userId, userId));
  if ((row?.n ?? 0) >= TOKEN_LIMIT) {
    return null;
  }
  const token = generateToken();
  await db.insert(apiTokens).values({
    userId,
    name,
    tokenHash: await hashToken(token),
    hint: token.slice(-4),
  });
  return token;
}

export async function revokeApiToken(userId: string, id: number) {
  await db.delete(apiTokens).where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)));
}

/** The owner of a token, or null when it is unknown or revoked. Records when it was last used. */
export async function userIdForToken(token: string): Promise<string | null> {
  const [row] = await db
    .update(apiTokens)
    .set({ lastUsedAt: sql`(datetime('now'))` })
    .where(eq(apiTokens.tokenHash, await hashToken(token)))
    .returning({ userId: apiTokens.userId });
  return row?.userId ?? null;
}
