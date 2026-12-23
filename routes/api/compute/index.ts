import { defineHandler } from "void";
import { requireAdminToken } from "../../../src/lib/compute-api";
import { listLeft } from "../../../src/lib/review/backlog";
import { ENGINE } from "../../../src/lib/review/solved";

// GET /api/compute — the boards the server leaves to `pnpm compute` (scripts/compute.ts), by id,
// and the version their numbers are to be of. Authorization: Bearer <API token of an admin>.
export const GET = defineHandler(async (c) => {
  await requireAdminToken(c.req.header("authorization"));
  return { engine: ENGINE, boards: await listLeft() };
});
