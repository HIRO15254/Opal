import { notes } from "@schema";
import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { and, db, desc, eq } from "void/db";
import { createNoteSchema, deleteNoteSchema } from "../src/lib/notes";

export type Props = InferProps<typeof loader>;

// ログインしていなければ /login へ移動させ、自分のメモだけを返す。
export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const rows = await db
    .select({ id: notes.id, body: notes.body, createdAt: notes.createdAt })
    .from(notes)
    .where(eq(notes.userId, user.id))
    .orderBy(desc(notes.id));
  return { user: { name: user.name }, notes: rows };
});

export const head = defineHead(() => ({ title: "メモ" }));

// 名前付きアクション。/dashboard?create と /dashboard?delete で呼び出す。
// 何も返さなければ loader が再実行され、画面が最新の状態になる。
export const actions = {
  create: defineHandler.withValidator({ body: createNoteSchema })(async (c, { body }) => {
    const user = requireAuth(c);
    await db.insert(notes).values({ userId: user.id, body: body.body });
  }),

  delete: defineHandler.withValidator({ body: deleteNoteSchema })(async (c, { body }) => {
    const user = requireAuth(c);
    // 自分のメモ以外は消せないよう、user_id も条件に入れる。
    const deleted = await db
      .delete(notes)
      .where(and(eq(notes.id, body.id), eq(notes.userId, user.id)))
      .returning({ id: notes.id });
    if (deleted.length === 0) {
      throw new HTTPException(404, { message: "メモが見つかりません" });
    }
  }),
};
