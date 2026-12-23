import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { findDrill, goOn } from "../../../../src/lib/drill/store";

// POST /api/drills/:id/follow — the auction after the user's call: the next decision or its end.
export const POST = defineHandler.withValidator({
  body: z.object({ question: z.number().int(), choice: z.string().max(5) }),
})(async (c, { body }) => {
  const user = requireAuth(c);
  const drill = await findDrill(user.id, Number(c.req.param("id")));
  const found = drill && (await goOn(body.question, body.choice));
  if (!found) {
    throw new HTTPException(404, { message: "この問題の続きはありません" });
  }
  return found;
});
