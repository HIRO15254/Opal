import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { z } from "zod";
import { MODEL_IDS } from "../../../src/lib/claude-models";
import { requireAdminToken } from "../../../src/lib/compute-api";
import { assertEngine, SolvedNumbers } from "../../../src/lib/review/engine";
import { takeReview } from "../../../src/lib/review/local";

// POST /api/reviews/:id — a review of the board, written on another computer (scripts/review.ts).
// 409 when it is of another version than the server's, 422 with what does not hold up.
export const POST = defineHandler(async (c) => {
  const userId = await requireAdminToken(c.req.header("authorization"));
  const body = z
    .object({
      engine: z.number(),
      model: z.enum(MODEL_IDS),
      text: z.string(),
      solved: SolvedNumbers,
    })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) {
    throw new HTTPException(400, { message: "Unexpected review" });
  }
  const { engine, ...review } = body.data;
  assertEngine(engine);
  const taken = await takeReview(userId, Number(c.req.param("id")), review);
  if (!taken) {
    throw new HTTPException(404, { message: "No such board" });
  }
  if (taken.issues.length > 0) {
    throw new HTTPException(422, { message: taken.issues.join("\n") });
  }
  return { ok: true };
});
