import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { canReview } from "../../../../src/lib/admin";
import { toSeat } from "../../../../src/lib/bridge";
import { asHttp } from "../../../../src/lib/claude";
import { readAuction, REVIEW_MODEL } from "../../../../src/lib/review/run";
import { findBoard, getSaved, saveReading } from "../../../../src/lib/review/store";

// POST /api/boards/:id/reading — the first step of a review: what each call of the board's
// auction shows, read by Claude. The saved reading is returned unless `again` asks for a new one,
// which also drops the review written from the old one.
export const POST = defineHandler.withValidator({
  body: z.object({ again: z.boolean() }),
})(async (c, { body }) => {
  const user = requireAuth(c);
  if (!canReview(user)) {
    throw new HTTPException(403, { message: "レビューは管理者のみ使えます" });
  }
  const owned = await findBoard(user.id, Number(c.req.param("id")));
  if (!owned) {
    throw new HTTPException(404, { message: "ボードが見つかりません" });
  }
  const saved = await getSaved(user.id, owned.key);
  if (saved && !body.again) {
    return { reading: saved.reading };
  }
  const { reading, costUsd } = await asHttp(() =>
    readAuction(user.id, owned.board, toSeat(owned.heroSeat, "S")),
  );
  await saveReading(user.id, owned.key, { reading, model: REVIEW_MODEL, costUsd });
  return { reading };
});
