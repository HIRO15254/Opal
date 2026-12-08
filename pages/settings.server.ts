import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { getAuth, requireAuth } from "void/auth";
import { z } from "zod";
import { googleErrorMessage, MIN_PASSWORD_LENGTH } from "../src/lib/auth-messages";
import { listApiTokens, revokeApiToken } from "../src/lib/api-tokens";
import { INSTRUCTIONS_MAX } from "../src/lib/genui/models";
import { canGenerate, isAdmin } from "../src/lib/genui/policy";
import { getInstructions, saveInstructions, usageByMonth } from "../src/lib/genui/store";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const accounts = await getAuth(c).api.listUserAccounts({ headers: c.req.raw.headers });
  // Google 連携に失敗すると、Better Auth が /settings?error=<コード> に戻す
  const linkError = c.req.query("error");
  return {
    user: { name: user.name, email: user.email },
    signInMethods: {
      password: accounts.some((a) => a.providerId === "credential"),
      google: accounts.some((a) => a.providerId === "google"),
    },
    linkError: linkError ? googleErrorMessage(linkError) : null,
    tokens: await listApiTokens(user.id),
    aiInstructions: canGenerate(user) ? await getInstructions(user.id) : null,
    genuiUsage: isAdmin(user) ? await usageByMonth() : null,
  };
});

export const head = defineHead(() => ({ title: "Settings" }));

export const actions = {
  // Google だけで登録したアカウントにパスワードを足す（Better Auth の setPassword はサーバー専用）。
  // 長さは validator で検査済みなので、Better Auth が投げるのは「既にパスワードがある」ときだけ。
  setPassword: defineHandler.withValidator({
    body: z.object({ password: z.string().min(MIN_PASSWORD_LENGTH).max(128) }),
  })(async (c, { body }) => {
    requireAuth(c);
    try {
      await getAuth(c).api.setPassword({
        body: { newPassword: body.password },
        headers: c.req.raw.headers,
      });
    } catch (error) {
      throw new HTTPException(400, {
        message: error instanceof Error ? error.message : "Could not set the password",
        cause: error,
      });
    }
  }),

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
