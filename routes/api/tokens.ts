import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { TOKEN_LIMIT, TOKEN_NAME_MAX } from "../../src/lib/api-token";
import { createApiToken } from "../../src/lib/api-tokens";

// POST /api/tokens — create an API token for the signed-in user (Settings page).
// The plain token is returned once; only its hash is stored.
export const POST = defineHandler.withValidator({
  body: z.object({ name: z.string().trim().min(1).max(TOKEN_NAME_MAX) }),
})(async (c, { body }) => {
  const user = requireAuth(c);
  const token = await createApiToken(user.id, body.name);
  if (!token) {
    throw new HTTPException(409, {
      message: `You can have up to ${TOKEN_LIMIT} tokens. Revoke one first.`,
    });
  }
  return { token };
});
