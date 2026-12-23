import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { z } from "zod";
import { requireAdminToken } from "../../../src/lib/compute-api";
import { boardToCompute, takeNumbers } from "../../../src/lib/review/backlog";
import { assertEngine, SolvedNumbers } from "../../../src/lib/review/engine";

const gone = () => new HTTPException(404, { message: "No such board" });

// GET /api/compute/:id — a board as the solver needs it, with the numbers saved for it.
export const GET = defineHandler(async (c) => {
  await requireAdminToken(c.req.header("authorization"));
  const found = await boardToCompute(Number(c.req.param("id")));
  if (!found) {
    throw gone();
  }
  return c.json(found);
});

// POST /api/compute/:id — the numbers of the board; the queue makes the verdicts from them.
// 409 when they are of another version than the server's.
export const POST = defineHandler(async (c) => {
  await requireAdminToken(c.req.header("authorization"));
  const body = z
    .object({ engine: z.number(), solved: SolvedNumbers })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) {
    throw new HTTPException(400, { message: "Unexpected numbers" });
  }
  assertEngine(body.data.engine);
  if (!(await takeNumbers(Number(c.req.param("id")), body.data.solved))) {
    throw gone();
  }
  return { ok: true };
});
