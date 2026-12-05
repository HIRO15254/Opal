import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler((c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  return { user: { name: user.name, email: user.email } };
});

export const head = defineHead(() => ({ title: "Settings" }));
