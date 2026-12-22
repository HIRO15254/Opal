import { getAuthenticatorName } from "@better-auth/passkey";
import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { getAuth, requireAuth } from "void/auth";
import { z } from "zod";
import { googleErrorMessage, MIN_PASSWORD_LENGTH } from "../src/lib/auth-messages";
import { listApiTokens, revokeApiToken } from "../src/lib/api-tokens";
import { isAdmin } from "../src/lib/admin";
import { usageByMonth } from "../src/lib/claude-usage";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const { api } = getAuth(c);
  const headers = c.req.raw.headers;
  const [accounts, passkeys] = await Promise.all([
    api.listUserAccounts({ headers }),
    api.listPasskeys({ headers }),
  ]);
  // Google 連携に失敗すると、Better Auth が /settings?error=<コード> に戻す
  const linkError = c.req.query("error");
  return {
    user: { name: user.name, email: user.email },
    signInMethods: {
      password: accounts.some((a) => a.providerId === "credential"),
      google: accounts.some((a) => a.providerId === "google"),
    },
    // A passkey registered without a name is labelled by its authenticator (AAGUID), when known.
    passkeys: passkeys.map((p) => ({
      id: p.id,
      label: p.name || getAuthenticatorName(p.aaguid) || "パスキー",
      // UTC date, so that the server and the browser render the same text.
      createdAt: new Date(p.createdAt).toISOString().slice(0, 10),
    })),
    linkError: linkError ? googleErrorMessage(linkError) : null,
    tokens: await listApiTokens(user.id),
    claudeUsage: isAdmin(user) ? await usageByMonth() : null,
  };
});

export const head = defineHead(() => ({ title: "設定" }));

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
        message: error instanceof Error ? error.message : "パスワードを設定できませんでした",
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
};
