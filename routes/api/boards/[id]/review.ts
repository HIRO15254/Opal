import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { asHttp } from "../../../../src/lib/genui/edit";
import { canReview } from "../../../../src/lib/genui/policy";
import { REVIEW_MODEL, SOLVED, writeReview } from "../../../../src/lib/review/run";
import { findBoard, getSaved, saveReview } from "../../../../src/lib/review/store";

// POST /api/boards/:id/review — the last step of a review: Claude explains every call and card
// the user chose, from the saved reading of the auction and the double dummy facts and odds the
// browser computed. The review is saved; the review page shows it.
export const POST = defineHandler.withValidator({
  body: z.object(SOLVED),
})(async (c, { body }) => {
  const user = requireAuth(c);
  if (!canReview(user)) {
    throw new HTTPException(403, { message: "Not allowed" });
  }
  const owned = await findBoard(user.id, Number(c.req.param("id")));
  if (!owned) {
    throw new HTTPException(404, { message: "Board not found" });
  }
  const saved = await getSaved(user.id, owned.key);
  if (!saved) {
    throw new HTTPException(409, { message: "The auction has not been read yet" });
  }
  const { review, claims, costUsd } = await asHttp(() =>
    writeReview({
      userId: user.id,
      owned,
      reading: saved.reading,
      cards: body.cards,
      odds: body.odds,
      language: /^ja\b/i.test(c.req.header("accept-language") ?? "") ? "Japanese" : "English",
    }),
  );
  await saveReview(user.id, owned.key, {
    review,
    claims,
    odds: body.odds,
    model: REVIEW_MODEL,
    costUsd,
  });
  return { saved: true };
});
