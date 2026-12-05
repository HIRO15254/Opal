import { userTable } from "@auth-schema";
import { sql } from "void/db";
import { index, integer, sqliteTable, text } from "void/schema-d1";

// ログインユーザーごとのメモ。認証テーブル（Better Auth）の user を参照する。
export const notes = sqliteTable(
  "notes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("notes_user_id_idx").on(table.userId)],
);
