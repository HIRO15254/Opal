import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { listApiTokens, revokeApiToken } from "../src/lib/api-tokens";
import { INSTRUCTIONS_MAX } from "../src/lib/genui/models";
import { canGenerate, isAdmin } from "../src/lib/genui/policy";
import { getInstructions, saveInstructions, usageByMonth } from "../src/lib/genui/store";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  return {
    user: { name: user.name, email: user.email },
    tokens: await listApiTokens(user.id),
    aiInstructions: canGenerate(user) ? await getInstructions(user.id) : null,
    genuiUsage: isAdmin(user) ? await usageByMonth() : null,
  };
});

export const head = defineHead(() => ({ title: "Settings" }));

export const actions = {
  revokeToken: defineHandler.withValidator({
    body: z.object({ id: z.number().int().positive() }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    await revokeApiToken(user.id, body.id);
  }),

  saveInstructions: defineHandler.withValidator({
    body: z.object({ instructions: z.string().max(INSTRUCTIONS_MAX) }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    if (!canGenerate(user)) {
      throw new HTTPException(403, { message: "Not allowed" });
    }
    await saveInstructions(user.id, body.instructions.trim());
  }),
};
