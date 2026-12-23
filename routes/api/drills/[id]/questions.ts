import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { findDrill, questionsFor } from "../../../../src/lib/drill/store";

// POST /api/drills/:id/questions — the next questions with their answers, without those the page
// has (`have`); `now` when it has none left to show. A POST, for it may have questions made.
export const POST = defineHandler.withValidator({
  body: z.object({ have: z.array(z.number().int()).max(50), now: z.boolean() }),
})(async (c, { body }) => {
  const user = requireAuth(c);
  const drill = await findDrill(user.id, Number(c.req.param("id")));
  if (!drill) {
    throw new HTTPException(404, { message: "練習が見つかりません" });
  }
  return { questions: await questionsFor(user.id, drill, body.have, body.now) };
});
