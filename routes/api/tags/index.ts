import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { TAG_COLORS, TAG_ICONS, TAG_LIMIT, TAG_NAME_MAX } from "../../../src/lib/tag-looks";
import { createTag } from "../../../src/lib/tags";

// POST /api/tags — a new tag of the signed-in user.
export const POST = defineHandler.withValidator({
  body: z.object({
    name: z.string().trim().min(1).max(TAG_NAME_MAX),
    icon: z.enum(TAG_ICONS),
    color: z.enum(TAG_COLORS),
  }),
})(async (c, { body }) => {
  const tag = await createTag(requireAuth(c).id, body);
  if (tag === "full") {
    throw new HTTPException(409, { message: `タグは${TAG_LIMIT}個までです` });
  }
  if (tag === "taken") {
    throw new HTTPException(409, { message: "同じ名前のタグが既にあります" });
  }
  return { tag };
});
