import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { googleErrorMessage } from "../src/lib/auth-messages";
import { redirectIfSignedIn } from "../src/lib/redirect-if-signed-in";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler((c) => {
  redirectIfSignedIn(c);
  // Google ログインに失敗すると、Better Auth が /login?error=<コード> に戻す
  const oauthError = c.req.query("error");
  return {
    oauthError: oauthError ? googleErrorMessage(oauthError) : null,
  };
});

export const head = defineHead(() => ({ title: "Log in" }));
