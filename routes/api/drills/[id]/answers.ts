import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { findDrill, saveAnswer } from "../../../../src/lib/drill/store";

// POST /api/drills/:id/answers — keeps the user's answer. A call that was not compared yet is now,
// and the question comes back with it.
export const POST = defineHandler.withValidator({
  body: z.object({ question: z.number().int(), choice: z.string().max(5) }),
})(async (c, { body }) => {
  const user = requireAuth(c);
  const drill = await findDrill(user.id, Number(c.req.param("id")));
  const saved = drill && (await saveAnswer(user.id, drill.id, body.question, body.choice));
  if (!saved) {
    throw new HTTPException(404, { message: "この問題には答えられません" });
  }
  return saved;
});
