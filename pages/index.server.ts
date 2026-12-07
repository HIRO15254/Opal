import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead } from "void";
import { getUser } from "void/auth";

// Signed-in users go straight to their tournaments.
export const loader = defineHandler((c) => {
  if (getUser()) {
    throw new HTTPException(302, { res: c.redirect("/tournaments") });
  }
  return {};
});

export const head = defineHead(() => ({ title: "Opal", titleTemplate: "" }));
