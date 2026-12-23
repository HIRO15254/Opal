import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { z } from "zod";
import { requireAdminToken } from "../../../src/lib/compute-api";
import { boardToCompute, takeNumbers } from "../../../src/lib/review/backlog";
import type { Solved } from "../../../src/lib/review/solved";
import { ENGINE } from "../../../src/lib/review/solved";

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

// Made by the same code as the server's own (scripts/compute.ts), so only the outline is checked.
const isSolved = (v: unknown): v is Solved =>
  z.object({ sims: z.array(z.unknown()), odds: z.array(z.unknown()) }).safeParse(v).success;

// POST /api/compute/:id — the numbers of the board; the queue makes the verdicts from them.
// 409 when they are of another version than the server's.
export const POST = defineHandler(async (c) => {
  await requireAdminToken(c.req.header("authorization"));
  const body = z
    .object({ engine: z.number(), solved: z.custom<Solved>(isSolved) })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) {
    throw new HTTPException(400, { message: "Unexpected numbers" });
  }
  if (body.data.engine !== ENGINE) {
    throw new HTTPException(409, { message: `The server is at version ${ENGINE}` });
  }
  if (!(await takeNumbers(Number(c.req.param("id")), body.data.solved))) {
    throw gone();
  }
  return { ok: true };
});
