import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { z } from "zod";
import { listApiTokens, revokeApiToken } from "../src/lib/api-tokens";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  return {
    user: { name: user.name, email: user.email },
    tokens: await listApiTokens(user.id),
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
};
