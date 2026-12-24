import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { canReview } from "../../../../src/lib/admin";
import { asHttp } from "../../../../src/lib/claude";
import { MODEL_IDS } from "../../../../src/lib/claude-models";
import { drawFigures, numbersOf } from "../../../../src/lib/review/backlog";
import { writeReview } from "../../../../src/lib/review/run";
import { findBoard, getSaved, saveReview } from "../../../../src/lib/review/store";

// POST /api/boards/:id/review — Claude explains every call and card the user chose, over what was
// computed of the board; what is not there yet is computed first. The review takes the place of
// the computed one, or of one written before.
export const POST = defineHandler.withValidator({
  body: z.object({ model: z.enum(MODEL_IDS) }),
})(async (c, { body: { model } }) => {
  const user = requireAuth(c);
  if (!canReview(user)) {
    throw new HTTPException(403, { message: "Claudeのレビューは管理者のみ使えます" });
  }
  const owned = await findBoard(user.id, Number(c.req.param("id")));
  if (!owned) {
    throw new HTTPException(404, { message: "ボードが見つかりません" });
  }
  const found = await numbersOf(owned, await getSaved(user.id, owned.key));
  if (!found?.solved) {
    throw new HTTPException(409, {
      message: "このボードには評価できるコントラクトかビッドの記録がありません",
    });
  }
  const { info, reading, solved } = found;
  const written = await asHttp(() =>
    writeReview({ userId: user.id, model, scoring: owned.scoring, info, solved }),
  );
  await saveReview(user.id, owned.key, {
    ...written,
    reading,
    claims: info.claims,
    odds: solved.odds,
    model,
  });
  await drawFigures(user.id, owned, info.claims);
  return { saved: true };
});
