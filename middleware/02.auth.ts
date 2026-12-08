import { defineMiddleware } from "void";
import type { AuthUser } from "void/auth";
import { getUser } from "void/auth";

// ログイン中のユーザーを全ページで useShared() から読めるようにする。
declare module "void" {
  interface CloudContextVariables {
    shared: {
      auth: { user: AuthUser | null };
    };
  }
}

export default defineMiddleware(async (c, next) => {
  c.set("shared", { auth: { user: getUser() } });
  await next();
});
