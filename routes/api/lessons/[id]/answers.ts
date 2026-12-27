import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { findLesson } from "../../../../src/lib/lessons/lessons";
import { saveExercise } from "../../../../src/lib/lessons/records";

// POST /api/lessons/:id/answers — keeps the user's answer to an exercise of the lesson.
export const POST = defineHandler.withValidator({
  body: z.object({ exercise: z.string().max(200), choice: z.string().max(5) }),
})(async (c, { body }) => {
  const user = requireAuth(c);
  const lesson = findLesson(c.req.param("id") ?? "");
  if (!lesson || !(await saveExercise(user.id, lesson, body.exercise, body.choice))) {
    throw new HTTPException(404, { message: "この例題には答えられません" });
  }
  return { saved: true };
});
