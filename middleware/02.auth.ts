import { defineMiddleware } from "void";
import type { AuthUser } from "void/auth";
import { getUser } from "void/auth";
import { navViews } from "../src/lib/genui/policy";

// ログイン中のユーザーと、サイドバーに出すビューを全ページで useShared() から読めるようにする。
// action の後は middleware が再実行されないので、ビュー一覧が変わる action は redirect で終える。
declare module "void" {
  interface CloudContextVariables {
    shared: {
      auth: { user: AuthUser | null };
      views: Array<{ id: number; title: string }>;
    };
  }
}

export default defineMiddleware(async (c, next) => {
  const user = getUser();
  const views = user && !c.req.path.startsWith("/api/") ? await navViews(user.id) : [];
  c.set("shared", { auth: { user }, views });
  await next();
});
