// サーバー専用（db/schema を読むため、ページのコンポーネントから import しないこと）。
import { createInsertSchema } from "void/drizzle-zod";
import { z } from "zod";
import { notes } from "../../db/schema";
import { NOTE_MAX_LENGTH } from "./note-limits";

/** メモ作成フォームの入力。テーブル定義から作り、前後の空白を除いて1〜500文字にする。 */
export const createNoteSchema = createInsertSchema(notes, {
  body: (schema) =>
    schema
      .trim()
      .min(1, "メモを入力してください")
      .max(NOTE_MAX_LENGTH, `${NOTE_MAX_LENGTH}文字以内で入力してください`),
}).pick({ body: true });

/** メモ削除の入力。 */
export const deleteNoteSchema = z.object({ id: z.coerce.number().int().positive() });
