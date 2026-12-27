import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { findDrill, saveAnswer } from "../../../../src/lib/drill/store";
import { lessonFor } from "../../../../src/lib/lessons/lessons";
import { advance } from "../../../../src/lib/lessons/records";

// POST /api/drills/:id/answers — keeps the user's answer. A call that was not compared yet is now,
// and the question comes back with it. `course`: how far the user has got with the lesson on the same
// situation; null when there is none or it had been passed before.
export const POST = defineHandler.withValidator({
  body: z.object({ question: z.number().int(), choice: z.string().max(5) }),
})(async (c, { body }) => {
  const user = requireAuth(c);
  const drill = await findDrill(user.id, Number(c.req.param("id")));
  const saved = drill && (await saveAnswer(user.id, drill.id, body.question, body.choice));
  if (!drill || !saved) {
    throw new HTTPException(404, { message: "この問題には答えられません" });
  }
  const lesson = lessonFor(drill.spec);
  return { ...saved, course: lesson && (await advance(user.id, lesson)) };
});
