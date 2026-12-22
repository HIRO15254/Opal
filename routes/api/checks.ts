import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { countWaiting } from "../../src/lib/review/backlog";

// GET /api/checks — how many of the user's boards are still being computed.
export const GET = defineHandler(async (c) => ({
  left: await countWaiting(requireAuth(c).id),
}));
