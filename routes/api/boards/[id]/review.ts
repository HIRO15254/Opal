import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { canReview } from "../../../../src/lib/admin";
import { asHttp } from "../../../../src/lib/claude";
import { REVIEW_MODEL, SOLVED, writeReview } from "../../../../src/lib/review/run";
import { findBoard, getSaved, saveReview } from "../../../../src/lib/review/store";

// POST /api/boards/:id/review — the last step of a review: Claude explains every call and card
// the user chose, from the saved reading of the auction and the double dummy facts, odds and
// contract simulations the browser computed. The review is saved; the review page shows it.
export const POST = defineHandler.withValidator({
  body: z.object(SOLVED),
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
  if (!saved) {
    throw new HTTPException(409, { message: "オークションがまだ読まれていません" });
  }
  const { review, claims, sheet, costUsd } = await asHttp(() =>
    writeReview({
      userId: user.id,
      owned,
      reading: saved.reading,
      alternatives: saved.alternatives ?? [],
      cards: body.cards,
      odds: body.odds,
      sims: body.sims,
    }),
  );
  await saveReview(user.id, owned.key, {
    review,
    claims,
    sheet,
    odds: body.odds,
    model: REVIEW_MODEL,
    costUsd,
  });
  return { saved: true };
});
