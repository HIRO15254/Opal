import { describe, expect, it } from "vite-plus/test";
import { NOTE_MAX_LENGTH } from "../src/lib/note-limits";
import { createNoteSchema, deleteNoteSchema } from "../src/lib/notes";

describe("createNoteSchema", () => {
  it("前後の空白を取り除く", () => {
    expect(createNoteSchema.parse({ body: "  買い物  " })).toEqual({ body: "買い物" });
  });

  it("空白だけのメモは受け付けない", () => {
    const result = createNoteSchema.safeParse({ body: "   " });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("メモを入力してください");
  });

  it(`${NOTE_MAX_LENGTH}文字までは受け付け、それを超えると拒否する`, () => {
    expect(createNoteSchema.safeParse({ body: "あ".repeat(NOTE_MAX_LENGTH) }).success).toBe(true);
    expect(createNoteSchema.safeParse({ body: "あ".repeat(NOTE_MAX_LENGTH + 1) }).success).toBe(
      false,
    );
  });

  it("body 以外のフィールド（userId など）は受け取らない", () => {
    expect(createNoteSchema.parse({ body: "メモ", userId: "someone-else" })).toEqual({
      body: "メモ",
    });
  });
});

describe("deleteNoteSchema", () => {
  it("フォームから来た文字列の id を数値にする", () => {
    expect(deleteNoteSchema.parse({ id: "42" })).toEqual({ id: 42 });
  });

  it("正の整数以外は拒否する", () => {
    for (const id of ["0", "-1", "1.5", "abc"]) {
      expect(deleteNoteSchema.safeParse({ id }).success).toBe(false);
    }
  });
});
