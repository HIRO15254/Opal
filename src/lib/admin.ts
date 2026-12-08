// Server only. Who counts as an admin (ADMIN_EMAILS), and what only admins may do.
import type { AuthUser } from "void/auth";
import { env } from "void/env";

function adminEmails(): Array<string> {
  return (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e !== "");
}

export function isAdmin(user: { email: string }): boolean {
  return adminEmails().includes(user.email.toLowerCase());
}

/** May have Claude review a board. Admins only for now: it spends the app's monthly budget. */
export function canReview(user: AuthUser): boolean {
  return isAdmin(user);
}
