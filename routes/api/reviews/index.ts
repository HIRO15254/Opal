import { defineHandler } from "void";
import { z } from "zod";
import { requireAdminToken } from "../../../src/lib/compute-api";
import { listToWrite } from "../../../src/lib/review/local";
import { ENGINE } from "../../../src/lib/review/solved";

// GET /api/reviews?month=2026-12 — the boards of the token's owner that `pnpm review`
// (scripts/review.ts) can have reviewed, and the version its numbers are to be of.
// Authorization: Bearer <API token of an admin>.
export const GET = defineHandler.withValidator({
  query: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }),
})(async (c, { query: { month } }) => {
  const userId = await requireAdminToken(c.req.header("authorization"));
  return { engine: ENGINE, boards: await listToWrite(userId, month) };
});
