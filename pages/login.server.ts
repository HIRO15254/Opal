import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { redirectIfSignedIn } from "../src/lib/redirect-if-signed-in";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler((c) => {
  redirectIfSignedIn(c);
  // Google ログインに失敗すると、Better Auth が /login?error=<コード> に戻す
  const oauthError = c.req.query("error");
  return {
    oauthError: oauthError ? `Google でのログインに失敗しました（${oauthError}）` : null,
  };
});

export const head = defineHead(() => ({ title: "ログイン" }));
