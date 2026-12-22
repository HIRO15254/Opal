import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { canReview } from "../../../../src/lib/admin";
import { asHttp } from "../../../../src/lib/claude";
import type { DecisionKey } from "../../../../src/lib/review/prompt";
import { answerQuestion } from "../../../../src/lib/review/run";
import { findBoard, getSaved, listThreads, saveAnswer } from "../../../../src/lib/review/store";
import { QUESTION_MAX } from "../../../../src/lib/review/words";

// POST /api/boards/:id/ask — a question about one decision of the board's review. Claude answers
// from the sheet the review was written from, the review and the earlier questions on the decision.
export const POST = defineHandler.withValidator({
  body: z.object({
    decision: z.custom<DecisionKey>(
      (v) => typeof v === "string" && /^(call|card):[1-9]\d?$/.test(v),
    ),
    question: z.string().trim().min(1).max(QUESTION_MAX),
  }),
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
  if (!saved?.review || !saved.sheet) {
    throw new HTTPException(409, {
      message: "質問するには、このボードをもう一度レビューしてください",
    });
  }
  const { review, sheet, updatedAt } = saved;
  const threads = await listThreads(user.id, owned.key, updatedAt);
  const { answer, costUsd } = await asHttp(() =>
    answerQuestion({
      userId: user.id,
      sheet,
      review,
      thread: threads.find((t) => t.decision === body.decision) ?? null,
      decision: body.decision,
      question: body.question,
    }),
  );
  await saveAnswer(user.id, owned.key, {
    reviewedAt: updatedAt,
    decision: body.decision,
    question: body.question,
    answer,
    costUsd,
  });
  return { answer };
});
