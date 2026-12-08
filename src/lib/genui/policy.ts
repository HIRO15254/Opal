// Server only. The one place that decides who may generate UI and use the web.
// To open generation to every user, change canGenerate (see the plan's "将来ユーザーに開放するとき").
import type { AuthUser } from "void/auth";
import { env } from "void/env";
import type { Viewer } from "./access";
import { listNavCandidates } from "./store";

function adminEmails(): Array<string> {
  return (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e !== "");
}

export function isAdmin(user: { email: string }): boolean {
  return adminEmails().includes(user.email.toLowerCase());
}

/** May edit views and parts with Claude. Admins only for now. */
export function canGenerate(user: AuthUser): boolean {
  return isAdmin(user);
}

/** May let Claude search and fetch the web. Stays admin-only after generation opens up. */
export function canUseWeb(user: AuthUser): boolean {
  return isAdmin(user);
}

/** May have Claude review a board. Admins only for now: it spends the same monthly budget. */
export function canReview(user: AuthUser): boolean {
  return isAdmin(user);
}

export function viewerOf(user: AuthUser): Viewer {
  return { id: user.id, admin: isAdmin(user), generate: canGenerate(user), web: canUseWeb(user) };
}

/** Sidebar views: the user's own, and public views owned by admins. */
export async function navViews(userId: string): Promise<Array<{ id: number; title: string }>> {
  const rows = await listNavCandidates(userId);
  return rows
    .filter(
      (v) =>
        v.ownerId === userId || (v.visibility === "public" && isAdmin({ email: v.ownerEmail })),
    )
    .map((v) => ({ id: v.id, title: v.title }));
}
