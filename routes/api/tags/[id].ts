import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { TAG_COLORS, TAG_ICONS, TAG_NAME_MAX } from "../../../src/lib/tag-looks";
import { deleteTag, setTag, updateTag } from "../../../src/lib/tags";

const Row = z.number().int().positive();

// PUT /api/tags/:id — another name, icon or colour.
export const PUT = defineHandler.withValidator({
  body: z.object({
    name: z.string().trim().min(1).max(TAG_NAME_MAX),
    icon: z.enum(TAG_ICONS),
    color: z.enum(TAG_COLORS),
  }),
})(async (c, { body }) => {
  if (!(await updateTag(requireAuth(c).id, Number(c.req.param("id")), body))) {
    throw new HTTPException(409, { message: "同じ名前のタグが既にあります" });
  }
  return { saved: true };
});

// PATCH /api/tags/:id — puts the tag on a tournament or a board, or takes it off.
export const PATCH = defineHandler.withValidator({
  body: z.object({
    what: z.union([z.object({ tournament: Row }), z.object({ board: Row })]),
    on: z.boolean(),
  }),
})(async (c, { body }) => {
  if (!(await setTag(requireAuth(c).id, Number(c.req.param("id")), body.what, body.on))) {
    throw new HTTPException(404, { message: "タグか、付ける相手が見つかりません" });
  }
  return { saved: true };
});

// DELETE /api/tags/:id — the tag alone; what it was on stays.
export const DELETE = defineHandler(async (c) => {
  await deleteTag(requireAuth(c).id, Number(c.req.param("id")));
  return { deleted: true };
});
