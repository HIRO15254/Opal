import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { SAVED_LAB } from "../../../../src/lib/review/solved";
import { findBoard, saveLab } from "../../../../src/lib/review/store";

// PUT /api/boards/:id/lab — what the review page's solver lab holds for the board: claims switched
// off or added, settings and the odds last solved, so that they are there on the next visit.
// `since` is the updatedAt of the reading the lab was opened from; `saved` is false when the
// auction has been read or the board reviewed again since, and the lab's state no longer applies.
export const PUT = defineHandler.withValidator({
  body: z.object({ since: z.string(), lab: SAVED_LAB }),
})(async (c, { body }) => {
  const user = requireAuth(c);
  const owned = await findBoard(user.id, Number(c.req.param("id")));
  if (!owned) {
    throw new HTTPException(404, { message: "ボードが見つかりません" });
  }
  return { saved: await saveLab(user.id, owned.key, body.since, body.lab) };
});
