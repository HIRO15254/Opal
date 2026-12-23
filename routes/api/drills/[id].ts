import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { deleteDrill } from "../../../src/lib/drill/store";

// DELETE /api/drills/:id — the drill and the user's answers in it.
export const DELETE = defineHandler(async (c) => {
  await deleteDrill(requireAuth(c).id, Number(c.req.param("id")));
  return { deleted: true };
});
