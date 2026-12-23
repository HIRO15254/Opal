import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { SPEC } from "../../../src/lib/drill/schema";
import { openDrill } from "../../../src/lib/drill/store";

// POST /api/drills — the signed-in user's drill for these conditions, a new one when needed.
export const POST = defineHandler.withValidator({ body: z.object({ spec: SPEC }) })(async (
  c,
  { body },
) => {
  const id = await openDrill(requireAuth(c).id, body.spec);
  if (id === "none") {
    throw new HTTPException(422, {
      message: "この条件に合う手が見つかりません。条件をゆるめてください。",
    });
  }
  if (id === "full") {
    throw new HTTPException(409, {
      message: "練習の数が上限です。使わないものを削除してください。",
    });
  }
  return { id };
});
